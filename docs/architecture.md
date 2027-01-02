# Architecture

Deterministic **code + data** pipeline for *In This Town* vertical story shorts. One episode directory (`episodes/<slug>/`) holds every input, intermediate, and output; each stage is a small Python or Blender tool that reads files from that directory. No network services are required at production time.

- Reference episode: [`episodes/01-mini-tear-tax/`](../episodes/01-mini-tear-tax/)
- Machine asset registry: [`assets/catalog.json`](../assets/catalog.json)
- Schema contracts: [`schemas/episode.schema.json`](../schemas/episode.schema.json), [`schemas/plan.schema.json`](../schemas/plan.schema.json)

## Design principles

| Principle | Meaning |
|---|---|
| Manifest-first | `episode.json` is the single per-episode configuration. Tools must not hardcode episode data (remaining legacy exceptions: [roadmap.md](roadmap.md)). |
| Voice is the clock | Voice lines → forced alignment → `plan.json` → frames/captions. Lock durations only after audio exists. |
| Standardised assets | Episodes configure reusable `.blend` packs, face atlas, animation clips, SFX, and voice presets instead of rebuilding infrastructure. |
| Deterministic & local | Seeded procedural audio/overlays, local Kokoro ONNX TTS, local Blender EEVEE, Python with pinned `requirements.txt`. |
| Incremental by default | Preview stills, targeted re-renders, per-line voice regeneration, audio/video split assembly. |

## Module map

| Stage | Responsibility | Inputs | Outputs | Code | Assets / config |
|---|---|---|---|---|---|
| 0 Scaffold & manifest | Episode identity, cast, lines, scenes, timing hooks | `templates/episode.json`, `episodes/_template/` | `episodes/<slug>/episode.json`, `script.md`, `audio/lines_txt/<slug>.txt` | `schemas/episode.schema.json`, `tools/itt_config.py`, `scripts/validate_episode.py` | `templates/*`, `.github/workflows/validate.yml` |
| 1 Script | Rule-first story, plants/payoffs, word budget | Brief, `docs/story-format.md` | `script.md`, locked lines | `templates/script_template.md`, `templates/shot_card.md` | `docs/story-format.md` |
| 2 Voice | Local Kokoro TTS + tape-speed resample | `episode.json -> cast`, `audio/lines_txt/<slug>.txt` | `audio/lines/<slug>.mp3`, `audio/voice_samples/*.mp3` | `tools/gen_voice.py` | `models/kokoro-v1.0.onnx`, `models/voices-v1.0.bin` |
| 3 Forced alignment | Word-level timestamps + transcript QA | `audio/lines/*.mp3`, `audio/lines_txt/*.txt` | `audio/words.json` | `tools/qa_transcribe.py` | `stable-ts` (preferred) or `faster-whisper` `base.en` |
| 4 Timing plan | Global + per-place voice clock | `episode.json -> scenes`, `audio/words.json` | `plan.json` | `tools/build_plan.py` | `schemas/plan.schema.json` |
| 5 SFX & beds | Procedural SFX and music beds | `episode.json -> beds / sfx_cues`, `plan.json` | `audio/sfx/*.wav`, `audio/beds/*.wav` | `tools/gen_audio.py` | 13 SFX, 9 beds (`docs/asset-standard.md`) |
| 6 Stage & animate (primary) | Blender EEVEE staging, poses, clips, cameras, faces | `episode.json -> blender`, optional `plan.json` | `stills/<shot_id>.jpg`, `frames/%06d.jpg` | `tools/blender/render_blender.py`, `tools/blender/animations.py` | `assets/blender/{rigs,world,vfx,sets}.blend`, `assets/blender/faces/`, `assets/blender/hair/` |
| 6 Stage & animate (secondary / legacy) | Roblox Studio R6 stills and Ken Burns/zoom frames | `episode.json -> places / cams`, `luau/*.lua` | `stills/<place>/<label>.jpg`, `stills/<place>_sheet.png`, `frames/*` | `tools/stills.py`, `tools/render.py`, `tools/studio_client.py` | `faces/` (legacy), `tools/luau/robux_lib.lua` |
| 7 Assemble | Voice/bed/SFX mix, ducking, loudnorm, cover-crop, captions, H.264/AAC MP4 | `plan.json`, `audio/words.json`, `audio/{lines,beds,sfx}`, `frames/` | `audio/master.wav`, `frames_final/`, `renders/<output_name>` | `tools/assemble.py` | `templates/episode.json`, safe-zone constants |
| 8 QA | Gate evidence G1–G6 + visual checks | Episode artifacts, final MP4 | `qa/G1_script.txt`, `qa/G2_voice.tsv`, `qa/G4_render_counts.tsv`, `qa/G5_audio_loudness.txt`, `qa/G6_probe.txt`, `qa/G6_line_onsets/` | `tools/qa_gate.py` | `docs/qa-gates.md` |
| 9 Delivery | Scene-by-scene watch, sign-off | Final MP4, QA evidence, stills | Approved `renders/<output_name>` | Human/agent visual check | `docs/qa-gates.md` |
| — Overlays | 2D motion-graphics PNG generators (currently manual/unwired) | Parameters | PNGs / previews | `tools/overlays.py` | `assets/blender/overlays_preview/` |

## Pipeline graph

```mermaid
flowchart TD
  M["episode.json: cast, lines, scenes, blender"] --> V["gen_voice.py: Kokoro ONNX + tape resample"]
  T["audio/lines_txt files"] --> V
  V --> A["audio/lines mp3"]
  A --> W["qa_transcribe.py: forced alignment"]
  T --> W
  W --> J["audio/words.json"]
  J --> P["build_plan.py: voice clock"]
  M --> P
  P --> PL["plan.json"]
  PL --> GA["gen_audio.py: SFX + beds"]
  PL --> BS["render_blender.py --stills-only: stills preview"]
  M --> BS
  BS --> ST["stills/shot_id.jpg: G3 + 7-point gate"]
  BS --> F["render_blender.py: frames/%06d.jpg"]
  PL --> F
  PL --> AS["assemble.py: mix, captions, encode"]
  J --> AS
  A --> AS
  GA --> AS
  F --> AS
  AS --> MP4["renders/output_name: G5 + G6"]
  PL --> QA["qa_gate.py: G1, G2, G4, G5, G6"]
  J --> QA
  MP4 --> QA
  QA --> D["Visual delivery check: G3, 7-point gate, full watch"]
```

## Contracts & invariants

### `episode.json` manifest

Validated by [`schemas/episode.schema.json`](../schemas/episode.schema.json); start from [`templates/episode.json`](../templates/episode.json) or `episodes/_template/`.

| Field | Shape | Notes |
|---|---|---|
| `slug`, `title`, `output_name`, `fps` | strings / int | `fps` is 30; output is `renders/<output_name>` (default `final.mp4`). |
| `cast` | `{prefix: {voice, lang?, speed?, tape?, role?}}` | `gen_voice.py` resolves the **longest cast-key prefix** of each line slug (e.g. `n` matches `n01_s1`). Keep each line slug prefixed with its `speaker` key. |
| `lines` | `[{slug, speaker, text, pause_after?}]` | Canonical line array added in this repo (template/validator). The current voice tools still read line text from `audio/lines_txt/<slug>.txt`; keep both byte-equivalent. |
| `scenes` | `[{id, place, lines: [slug, ...]}]` | Ordered beat/scene list; `id` is plan scene id and Blender shot id (`S1`, `S2`, ...). |
| `places` | `{place: {file, shots: [[label, t, cam_pos, look_pos, fov], ...]}}` | Legacy Roblox Studio stills contract. |
| `cams` | `{scene: [[u, pos, look, fov], ...]}` | Legacy Studio camera keyframes. |
| `fill_scenes` | array | Legacy Studio frame-fill list. |
| `beds` | `[{scene, file, gain_db, max_dur?}]` | Music bed per scene; `file` resolves under `audio/beds/`. |
| `sfx_cues` | `[{type, ...}]` | Types: `word` (`slug, word, occ?, offset?`), `scene` (`scene, offset?`), `scene_end` (`scene, offset?`), `local` (`scene, local_t`); payload also carries `file` (under `audio/sfx/`) and `gain_db`. |
| `stress_words` | `[string]` | Highlighted yellow in captions (also `names` and numbers). |
| `names` | `[string]` | Proper nouns highlighted in captions. |
| `end_card` | `null` or `{text, duration?}` | Optional; reference style avoids end cards. |
| `threejs_seg2scene` | object | Three.js fallback scene mapping. |
| `blender` | object | Blender EEVEE staging (`aspect`, `characters`, `shots`). |

#### `blender` block

| Field | Contract |
|---|---|
| `blender.aspect` | `"9:16"` (default, 1080×1920) or `"16:9"` (1920×1080). |
| `blender.characters.<id>` | `archetype` (one of 8), `scale` `[x,y,z]`, `head_scale`, `hair`, `eye_color` (`dark|red|blue|green|gold`), `bandage` bool, `accessories` (subset of 10 `acc_*`), `hide_lapels` bool, `colors` `{skin,hair,torso,sleeve,pants,skirt,cap,glow_cuff}` sRGB `0..1`. Colors/hair/accessories are defined **only** here. |
| `blender.shots[]` | `id`, `set` (default `set_town_street`), `mood` (`day|sunset|night|indoor`), `duration` (fallback seconds), `props` (`[{asset, pos?, yaw?, scale?, color?}]`; `env_*` from `world.blend`, others from `vfx.blend`), `vfx` (`[{asset, pos?, scale?}]`), `characters`, `cam_start`, `cam_end`, `cam_move`. |
| Per-shot character | `id`, `archetype?`, `pos?`, `pos_end?`, `yaw?`, `yaw_end?`, `face?`, `anim?`, `anim_speed?`, `pose?`, `pose_end?`, `talking?`, `auto_blink?`. |
| Precedence | Valid `anim` wins over `pose`/`pose_end`; `pose_end` applies only without a valid `anim`. A valid `cam_end` ignores `cam_move`. |
| Defaults | `cam_start` `{pos:[0,-10,4.0], look:[0,0,3.4], lens:45, fstop:2.4}`; `talking` defaults true for `talk` / `talk_excited` / `argue`; `auto_blink` defaults true except under `--stills-only`; `duration` default 2.0 s when no matching plan scene. |
| Renderer flags | `--work <dir>` (required), `--aspect 9:16|16:9`, `--scenes S1,S2` (comma-separated **shot IDs**), `--stills-only`, `--samples` (default 24). |

Renderer settings fixed in `render_blender.py`: EEVEE (`BLENDER_EEVEE_NEXT` / `BLENDER_EEVEE`), JPEG quality 92, AgX Medium High Contrast (Filmic fallback), CPU compositor bloom (Threshold 2.5, Strength 0.35). It writes `stills/<shot_id>.jpg` or `frames/%06d.jpg` and performs **no** audio or encoding.

### `plan.json` timing contract

Validated by [`schemas/plan.schema.json`](../schemas/plan.schema.json); example in [`templates/plan_example.json`](../templates/plan_example.json).

Shape: `{lines: {slug: {g0, g1, place, scene}}, scenes: [{id, place, g0, g1, l0, l1, lines}], total, local_totals}`.

Timing rules implemented in `build_plan.py`:

1. Global cursor starts at `0.2 s`.
2. Each line is trimmed to its speech span (`words[0].start` .. `words[-1].end`): `g0 = cursor - ls`, `g1 = cursor + (le - ls)`.
3. Gap after each line: `+0.22 s` intra-scene, `+0.45 s` after the last line of a scene.
4. Scene `g1` extends by `+0.30 s` tail; the next scene starts no earlier than `seg_g1 + 0.15` (the `0.45 s` gap already covers tail + `0.15`).
5. Local per-place clock: `l0` = cursor for that place (starts `0`), `l1 = l0 + (g1 - g0)`; the place cursor advances by `l1 + 0.50 s` before the next scene at the same place.
6. `total` = final global cursor.

Downstream consumers:

| Consumer | Use of `plan.json` |
|---|---|
| `render_blender.py` | Shot whose `id` matches a plan scene renders frames `floor(g0*fps) .. ceil(g1*fps)` inclusive; unmatched shots use `duration` sequentially from frame 0. |
| `gen_audio.py` | Sizes beds to `plan.total` and scene lengths. |
| `assemble.py` | Scene output order/durations from actual rendered frame counts; SFX cue resolution; caption timing from `words.json` + timeline. |
| `qa_gate.py` | G4 expected frame counts per scene; G6 approximate line-onset extraction. |

### Intermediate file contracts

| Artifact | Shape | Producer → consumers |
|---|---|---|
| `audio/lines/<slug>.mp3` | 48 kHz mono MP3, 128k, trimmed + tape-resampled | `gen_voice.py` → `qa_transcribe.py`, `assemble.py` |
| `audio/words.json` | `{slug: {script, transcript, duration, similarity, words: [{w, start, end}]}}` | `qa_transcribe.py` → `build_plan.py`, `assemble.py`, `qa_gate.py` |
| `plan.json` | See above | `build_plan.py` → `gen_audio.py`, `render_blender.py`, `assemble.py`, `qa_gate.py` |
| `frames/%06d.jpg` | Zero-padded frames at manifest `fps` | Blender / legacy renderer → `assemble.py`, G4 |
| `audio/master.wav` | Mixed, ducked, loudnorm target `-14 LUFS`, `-1.5 dBTP` ceiling | `assemble.py` → final mux, G5 |
| `renders/<output_name>` | 1080×1920, 30 fps, H.264 `yuv420p` TV range, AAC 48 kHz 160k | `assemble.py` → G5, G6, delivery |
| `qa/*` | Gate evidence files + onset contact sheet | `qa_gate.py` → visual review / sign-off |

## Iteration velocity mechanisms

| Mechanism | How | Tool |
|---|---|---|
| Still previews | 1 midpoint JPEG per shot to `stills/<shot_id>.jpg` instead of full frame sequence; pair with the 7-point gate | `render_blender.py --stills-only` |
| Targeted shot re-render | `--scenes S3,S7` re-renders only those shot IDs | `render_blender.py --scenes` |
| Per-line voice regen | Regenerate named slugs, overwrite with `--force`; existing MP3s are skipped by default | `gen_voice.py --slugs ... --force` |
| Audio-only pass | Rebuild stems + `audio/master.wav` without touching frames | `assemble.py --audio-only` |
| Video-only pass | Re-caption + re-encode using existing `audio/master.wav` | `assemble.py --video-only` |
| Caption tuning | `pop` (1 word) vs `chunk` (2–3 words), `--skip-captions` for clean plates | `assemble.py --caption-mode` |
| Plan as timing hub | Rebuilding `plan.json` shifts matched shots/captions/SFX in one step | `build_plan.py` |
| Local deterministic assets | Procedural SFX/beds/overlays; local Kokoro ONNX; `.blend` packs load from disk | `gen_audio.py`, `overlays.py`, `gen_voice.py`, `assets/blender/` |
| Schema-first edits | Validate manifest/plan before spending render time | `schemas/*.json`, CI workflow |

Detailed loops: [iteration-playbook.md](iteration-playbook.md).

## Concurrency model

- **Episode isolation**: each worker owns `episodes/<slug>/`; never edit another episode's folder or consume its outputs.
- **Shared-asset lock (Rule #283)**: `tools/`, `schemas/`, `templates/`, `assets/`, and generated `.blend` packs are shared. Confirm ownership before editing or regenerating; `build_assets.py` rewrites whole pack files and must never run while another agent renders from them.
- **Artifact locks**: `frames/`, `stills/`, `audio/`, `renders/`, `qa/` inside an episode belong to that episode's active worker.
- **CI**: `.github/workflows/validate.yml` validates manifests/plans (and repo structure) without rendering; see [workflow.md](workflow.md#validation).

## Current implementation constraints

Details and acceptance criteria live in [roadmap.md](roadmap.md).

- **Manifest split**: in the source workspace, Ep1 was legacy Studio and `00-*` were Blender-only. In this standalone repo, `episodes/01-mini-tear-tax/` and `00-*` are Blender-canonical episodes; legacy Studio keys (`places`, `cams`, `fill_scenes`) remain supported in the schema and tools, and legacy tool coupling remains (see bullets below).
- **Hardcoded Ep1 logic**: `gen_audio.py` keys several beds to scene IDs `S2,S3,S4,S5,S7,S9,S12`; `assemble.py` slices `bed_numbers.wav` / `bed_piano_soft.wav` using `seg.g0`; `assemble.py` output is always 1080×1920; `qa_gate.py` G5/G6 assume 1080×1920; `itt_config.py` default work is `episodes/01-mini-tear-tax`.
- **16:9 mismatch**: `render_blender.py` supports 16:9, but `assemble.py` always cover-crops to 1080×1920 and has no caption/encode path for 1920×1080.
- **Asset loading**: `vfx_fireball_core` child is not auto-appended; `BouxR6` collection is appended per character per shot; face textures reload per frame; `assets/blender/hair/` is empty by default; no per-episode asset overrides; `overlays.py` has no assembly wiring.
- **QA limits**: G3 is manual (`--gates G3` skips); `qa_gate.py` does not hard-fail on G2 similarity `<0.85`; G6 onset frames use approximate timing (raw line span scaled to MP4 duration).
- **Repo hygiene**: fixed `/tmp/robux_*` temp paths were replaced with work-local temp files in this repo's `gen_voice.py`; no runtime lock file exists yet for shared assets.

See also: [workflow.md](workflow.md) · [asset-standard.md](asset-standard.md) · [qa-gates.md](qa-gates.md) · [roadmap.md](roadmap.md)
