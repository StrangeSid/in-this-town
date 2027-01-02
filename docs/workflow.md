# Workflow

End-to-end production runbook from empty episode folder to QA-verified 1080×1920 MP4. For module/contract details see [architecture.md](architecture.md); for stage-by-stage editing loops see [iteration-playbook.md](iteration-playbook.md).

## Prerequisites & setup

| Dependency | Requirement | Check / install |
|---|---|---|
| Python | 3.10+ venv with [`requirements.txt`](../requirements.txt) (`kokoro-onnx`, `soundfile`, `numpy`, `pillow`, `faster-whisper` / `stable-ts`, etc.) | `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt` |
| FFmpeg / FFprobe | With `loudnorm`, `sidechaincompress`, `libx264`, `aac` | `ffmpeg -version` (Homebrew paths are auto-added by `tools/itt_config.py`) |
| Blender | 5.x (Apple Silicon: `brew install --cask blender`); primary visual backend | `blender --version` |
| Kokoro ONNX models | Local weights (gitignored) at `models/kokoro-v1.0.onnx` and `models/voices-v1.0.bin` | `ls models/` — no network TTS is used |
| Alignment model | Optional `stable-ts` (preferred by `qa_transcribe.py`); otherwise `faster-whisper` uses/caches `base.en` locally on first run | Installed via requirements; runs locally |
| Roblox Studio (optional) | StudioMCP at `/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP`; set `StarterPlayer.AvatarJointUpgrade = Disabled`; copy Studio faces to `content/textures/robuxfaces/` | Legacy/secondary route only |
| Node/Playwright (optional) | Three.js fallback route | Only when Blender/Studio unavailable |

All commands below run from the repository root with the work directory in a shell variable:

```bash
W=episodes/<slug>
```

Use `.venv/bin/python` (or `python3` with an activated venv). Every tool accepts `--work "$W"`; `tools/itt_config.py` also reads `ITT_WORK` / `ROBUX_WORK` and defaults to `episodes/01-mini-tear-tax`, so **always pass `--work` explicitly** to avoid touching the reference episode.

## Validation

Manifest and plan schemas live in [`schemas/episode.schema.json`](../schemas/episode.schema.json) and [`schemas/plan.schema.json`](../schemas/plan.schema.json). CI runs [`.github/workflows/validate.yml`](../.github/workflows/validate.yml) on push/PR (unit tests, episode manifest validation, beat check). Local equivalents via the root [`Makefile`](../Makefile):

```bash
# Manifest schema + line/lines_txt/cast contract
make validate EPISODE="$W"

# Story beat checks (word budget/runtime, rule line, line length, last line, quotes, Now, banned patterns)
make beat EPISODE="$W"

# Unit tests (CI parity)
make test
```

The Makefile defaults to `EPISODE=episodes/01-mini-tear-tax`, so always pass `EPISODE=...`. The validator can also be run directly: `python3 scripts/validate_episode.py episodes/<slug>` (checks catalog/asset presence, manifest structure, `episode.json` ↔ `audio/lines_txt` line sync, cast prefix/voice rules, scenes, `plan.json`, beds/SFX cues, Blender characters/shots, and scene/shot ID cross-references). Validate `episode.json` before voice generation and `plan.json` after planning; do not start a render on an invalid manifest. Makefile convenience targets mirror the individual tool commands below (`make voice`, `align`, `plan`, `audio`, `stills`, `render`, `assemble`, `qa`). Note `make render` passes `--samples 16` for faster drafts; use `--samples 24` (direct Blender command in Stage 6) for final delivery.

## New episode workflow

1. **Scaffold**: `make new SLUG=<slug> TITLE="In This Town: <Rule>"` (wraps `python3 scripts/new_episode.py <slug> --title ...`; creates `episodes/<slug>/episode.json`, `script.md`, `shot_card.md`, and `audio/lines_txt/<line_slug>.txt` stubs from `templates/`). Alternative: copy `episodes/_template/` (and edit `slug`, `title`, `output_name`, `fps` manually).
2. **Write the script**: fill `script.md` from [`templates/script.md`](../templates/script.md) / [`templates/script_template.md`](../templates/script_template.md) using [story-format.md](story-format.md).
3. **Lock lines**: populate `episode.json -> lines[]` (`slug`, `speaker`, `text`, `pause_after?`), create byte-equivalent `audio/lines_txt/<slug>.txt` files, define `cast` prefixes, `scenes[]`, `stress_words`, `names`. Prefix each line slug with its cast key.
4. **Validate** `episode.json` against the schema, then run G1.
5. **Voice → alignment → plan**: cast voices, generate MP3s, align words, build `plan.json`. Do not write shot durations until `plan.json` exists.
6. **Audio**: generate SFX/beds, write `beds` and `sfx_cues` (or default to a single ducked bed per scene).
7. **Stage**: write `blender.characters` and `blender.shots` (shot IDs matching `scenes[].id` for automatic timing). Preview stills, pass G3 + 7-point gate, then full render.
8. **Assemble & QA**: mix/caption/encode, run G1–G6, watch the final MP4 scene-by-scene, sign off.

## Full stage table (0–9)

| Stage | Action | Command | Outputs | Gate |
|---|---|---|---|---|
| **0 Scaffold** | Copy template episode; fill identity fields | `make new SLUG=<slug> TITLE="In This Town: <Rule>"` (wraps `scripts/new_episode.py`) or `cp -R episodes/_template "$W"` | `episodes/<slug>/episode.json`, `script.md`, `shot_card.md`, `audio/lines_txt/*.txt` | Schema validation (`make validate EPISODE="$W"`), beat check (`make beat EPISODE="$W"`) |
| **1 Script** | Write beats, lines, plants/payoffs, shot cards | Edit `"$W/script.md"`, `episode.json -> lines[]`, and `$W/audio/lines_txt/*.txt` | Locked lines | **G1** (`<= 400` words, est `<= 90.9 s`) |
| **2a Voice audition** (optional) | Compare Kokoro voices/tape on first line | `.venv/bin/python tools/gen_voice.py --work "$W" --samples [--voices am_adam,am_puck,af_nicole,bm_george] [--tape 1.30]` | `audio/voice_samples/sample_<voice>_x<tape*100>.mp3` | Pick cast |
| **2b Voice generation** | Synthesize all lines locally + tape-speed resample | `.venv/bin/python tools/gen_voice.py --work "$W"` | `audio/lines/<slug>.mp3` | Check printed WPM/centroid; fix `PITCH-WARN` / `WPM-WARN` |
| **3 Forced alignment** | Word timestamps + transcript similarity | `.venv/bin/python tools/qa_transcribe.py --work "$W"` | `audio/words.json` | **G2** |
| **4 Timing plan** | Build global + per-place clock | `.venv/bin/python tools/build_plan.py --work "$W"` | `plan.json` | Validate against plan schema |
| **5 SFX & beds** | Synthesize procedural SFX and music beds | `.venv/bin/python tools/gen_audio.py --work "$W"` | `audio/sfx/*.wav`, `audio/beds/*.wav` | — (verify cue placement in mix) |
| **6a Visual preview** | Render 1 midpoint still per shot (primary: Blender; legacy: Studio) | `blender --background --python tools/blender/render_blender.py -- --work "$W" --stills-only` | `stills/<shot_id>.jpg` | **G3** manual + 7-point gate |
| **6b Final frames** | Render every frame of every plan-matched shot | `blender --background --python tools/blender/render_blender.py -- --work "$W" --samples 24` | `frames/%06d.jpg` | **G4** |
| **7 Assemble** | Mix voice/beds/SFX with ducking + loudnorm, cover-crop, captions, encode | `.venv/bin/python tools/assemble.py --work "$W"` | `audio/master.wav`, `frames_final/`, `renders/<output_name>` | **G5**, **G6** |
| **8 QA gates** | Run automated checks; write evidence | `.venv/bin/python tools/qa_gate.py --work "$W" --gates G1,G2,G4,G5,G6` | `qa/G1_script.txt`, `qa/G2_voice.tsv`, `qa/G4_render_counts.tsv`, `qa/G5_audio_loudness.txt`, `qa/G6_probe.txt`, `qa/G6_line_onsets/onsets_sheet.png` | All PASS |
| **9 Delivery** | Watch final MP4 scene-by-scene; verify every line/scene present, pacing, captions, loudness; sign off | Human/agent visual review | Approved `renders/<output_name>` | End-to-end QA (Rule #286) |

### Stage 2–4 notes

- `--samples` uses the first `audio/lines_txt/*.txt` file and writes `sample_<voice>_x<tape*100>.mp3` under `audio/voice_samples/`. `--voices` default is `am_adam,bf_emma,am_eric,am_puck`; `--tape` default `1.30`.
- `gen_voice.py` skips existing `audio/lines/<slug>.mp3` unless `--force`. Regenerate named lines with `.venv/bin/python tools/gen_voice.py --work "$W" --slugs narrator_04_wagon,hero_05_me --force`.
- Tape speed uses FFmpeg `asetrate + aresample`, never `atempo`. `gen_voice.py` prints per-line WPM and spectral-centroid ratio and flags `PITCH-WARN` (`tape >= 1.25` and centroid ratio `< 1.12`) or `WPM-WARN` (outside 220–300). It does **not** write `voice_meta.json`; use the printed ratios and G2.
- `qa_transcribe.py` prefers `stable-ts` (`faster-whisper base.en`) if installed, else falls back to plain `faster-whisper base.en` (CPU int8). It writes `audio/words.json` (not `transcripts.json`). Similarity `< 0.85` is flagged but does not hard-fail in code.
- `build_plan.py` writes only `plan.json` (no `audio_plan.json` / `timing_plan.json`).

### Stage 6 notes (primary Blender EEVEE)

```bash
# Preview stills (midpoint of each shot) -> stills/<shot_id>.jpg
blender --background --python tools/blender/render_blender.py -- --work "$W" --stills-only

# Re-preview selected shots only (shot IDs, never 1,2)
blender --background --python tools/blender/render_blender.py -- --work "$W" --stills-only --scenes S3,S7

# Full render -> frames/%06d.jpg
blender --background --python tools/blender/render_blender.py -- --work "$W" --samples 24

# Optional overrides
blender --background --python tools/blender/render_blender.py -- --work "$W" --aspect 9:16 --samples 24
```

- `--scenes` takes comma-separated **shot IDs** (`S1,S2`); `--samples` defaults to 24.
- Shot `id` must equal a plan scene `id` to inherit `plan.json` timing (`floor(g0*fps)..ceil(g1*fps)`). Unmatched shots fall back to `duration` (default 2.0 s) sequentially from frame 0.
- `--aspect 16:9` renders 1920×1080 but there is currently no 16:9 encode/caption path in `assemble.py` ([roadmap.md](roadmap.md)).
- Asset regeneration is under lock: see [asset-standard.md](asset-standard.md#adding-or-regenerating-assets-safely).

### Stage 7 notes (assembly flags)

| Flag | Effect |
|---|---|
| `--caption-mode pop` (default) | Single-word caption pop, timed to `words.json` |
| `--caption-mode chunk` | 2–3 word phrase chunks |
| `--skip-captions` | Clean encode without burned captions |
| `--audio-only` | Build voice/bed/SFX mix → `audio/master.wav`, then exit |
| `--video-only` | Reuse existing `audio/master.wav`; re-crop frames, re-caption, re-encode |
| `--no-duck` | Disable FFmpeg `sidechaincompress` ducking (debug only; never deliver) |
| `--allow-partial` | Tolerate missing frames inside scenes (debug only; never final) |

Assembly output: `renders/<output_name>` (default `final.mp4`). Captions use Arial Black (`/System/Library/Fonts/Supplemental/Arial Black.ttf`), centered at `x = 504`, `y = 1140`, max width 820 px; `stress_words`, `names`, and numbers highlight yellow.

### Stage 8 notes (QA)

```bash
.venv/bin/python tools/qa_gate.py --work "$W" --gates G1,G2,G4,G5,G6   # default runs all five
.venv/bin/python tools/qa_gate.py --work "$W" --gates G2              # single gate
```

`--gates G3` is not automated (prints SKIP); G3 is the manual stills review. After a passing run, open `qa/G6_line_onsets/onsets_sheet.png` and confirm each onset frame matches its line.

## Fast iteration cheat-sheet

| Change | Edit | Command(s) | Then check |
|---|---|---|---|
| Line text | `episode.json -> lines[]`, `audio/lines_txt/<slug>.txt` | `gen_voice.py --work "$W" --slugs <slug> --force` → `qa_transcribe.py` → `build_plan.py` | G1, G2, then re-render affected shot IDs |
| Recorder / reorder scenes or lines | `episode.json -> scenes` | `build_plan.py` → `gen_audio.py` | Re-render shots whose timing shifted; reassemble |
| Voice/casting | `episode.json -> cast` | Regenerate affected lines with `--force` → align → plan | G2 (WPM 252–267, pitch centroid) |
| One shot's staging/pose/camera | `episode.json -> blender.shots[]` | `render_blender.py --stills-only --scenes S3` → then `--scenes S3` | 7-point gate, G4 |
| SFX cue / bed / gain | `episode.json -> sfx_cues / beds` | `assemble.py --work "$W"` (or `--audio-only` to test mix only) | G5, G6, listen |
| Captions only | `episode.json -> stress_words / names` | `assemble.py --work "$W" --video-only [--caption-mode chunk]` | G6, caption safe zone |
| Full clean rebuild | — | Stages 2→7 in order | All gates |

## Safe zone & delivery specs

**Universal 9:16 safe zone (1080×1920)** — clear of Shorts/Reels/TikTok chrome simultaneously:

- Horizontal: `x = 120..888` (right-rail action icons occupy `x >= 900`).
- Vertical: `y = 288..1248` (top header `< 288 px`; bottom UI `> 1248 px`).
- Captions: centered at `(504, 1140)` (~59.4% height), max width 820 px, active highlight yellow. Research-observed caption bands sit ~55–63% H (and ~66–68% H for close-up/low placements); keep text inside the safe box and below chests/signs.

**Delivery spec** (verified by G5/G6):

| Property | Required |
|---|---|
| Resolution / aspect | 1080×1920, 9:16 |
| Frame rate | 30 fps |
| Video codec / pixel format | H.264 (`libx264`), `yuv420p`, TV range (`scale=in_range=full:out_range=tv`) — reject `yuvj420p` |
| Audio codec | AAC, 48 kHz, ~160 kbps; voice-led with ducked bed |
| Loudness / peaks | Integrated `-14.0 ± 0.5 LUFS` (G5), true peak `<= -1.0 dBTP`, LRA `<= 4.0 LU` |
| Runtime | Fast variants ~30–90 s; classic up to 2:15 (G1 `<= 90.9 s` at 264 wpm unless gate adjusted/split) |

## Optional routes

### Roblox Studio stills + frame renderer (secondary / legacy)

1. Generate/copy faces: `.venv/bin/python tools/make_faces.py` → `faces/` (28 PNGs), copy to Roblox Studio `content/textures/robuxfaces/`.
2. In Studio, set `StarterPlayer.AvatarJointUpgrade = Disabled`; place episode Luau sets in `$W/luau/place*.lua` and reference them from `episode.json -> places` (`file`, `shots`) plus `cams`.
3. Capture stills: `.venv/bin/python tools/stills.py --work "$W" place1 [shot_labels...] [--save]` → `stills/place1/<label>.jpg` + `stills/place1_sheet.png` (`--save` calls StudioMCP `save_place`).
4. Render Ken Burns / crop / zoom frames: `.venv/bin/python tools/render.py --work "$W" [--scenes S1,S2] [--fps 30]` → `frames/%06d.jpg` (resumable; skips existing frames > 1 KB).
5. Continue with stage 7 (`assemble.py`) and stage 8 (`qa_gate.py`).

Studio traps (no `_G` across `execute_luau`, `Terrain:Clear()`, `CastShadow=false` on face cards, hide welded parts via `Transparency`, frame in center third) are documented in [`skills/in-this-town/references/camera-and-places.md`](../skills/in-this-town/references/camera-and-places.md) and `tools/luau/robux_lib.lua`.

### Three.js fallback

Use only when Blender and Studio are unavailable: `tools/gen_3js_audio.py --work "$W"` prepares audio timing for a browser-rendered route; `threejs_seg2scene` in `episode.json` maps segments to scenes. See [`skills/in-this-town/references/camera-and-places.md`](../skills/in-this-town/references/camera-and-places.md) for legacy notes; this route is not the standard path.

## Output layout

```text
episodes/<slug>/
├── episode.json          # manifest (single source of truth)
├── script.md             # beat sheet, plants, cast, per-line QA
├── plan.json             # voice clock (generated)
├── audio/
│   ├── lines_txt/        # <slug>.txt mirrors of episode.json -> lines[].text
│   ├── lines/            # <slug>.mp3 (gen_voice.py)
│   ├── voice_samples/    # audition MP3s (--samples)
│   ├── words.json        # word timings (qa_transcribe.py)
│   ├── sfx/  beds/       # procedural WAVs (gen_audio.py)
│   ├── master.wav        # loudnorm master (assemble.py)
│   └── frames...         # only if using legacy Studio route
├── stills/               # preview stills (render_blender.py --stills-only)
├── frames/               # <shot>/%06d.jpg final frames
├── frames_final/         # cropped+captioned frames (assemble.py)
├── renders/              # <output_name> final MP4
└── qa/                   # gate evidence + onset contact sheet
```

Next: [qa-gates.md](qa-gates.md) for pass criteria and sign-off · [iteration-playbook.md](iteration-playbook.md) for targeted loops.
