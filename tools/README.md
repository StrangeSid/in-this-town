# Pipeline Tools

Episode-agnostic Python/Blender tooling for **In This Town**. Every script resolves the episode directory via `tools/itt_config.py` (`--work <dir>` → `ITT_WORK` → `ROBUX_WORK` → `episodes/01-mini-tear-tax`) and reads `<work>/episode.json`.

## Visual Backends

| Priority | Backend | Modules | When to use |
|---|---|---|---|
| **Primary** | Blender EEVEE + shared `.blend` packs | `tools/blender/build_assets.py`, `tools/blender/animations.py`, `tools/blender/render_blender.py`, `tools/make_anime_faces.py`, `tools/overlays.py` | Default for all new episodes. Headless, deterministic, 9:16 and 16:9, animated poses/characters, bloom + shallow DoF, 90 anime faces, 21 world props, 7 sets. |
| **Secondary** | Roblox Studio MCP (`robux_lib.lua`) | `tools/stills.py`, `tools/render.py`, `tools/studio_client.py`, `tools/make_faces.py`, `tools/luau/robux_lib.lua` | Legacy / special Roblox-native sets when Studio is open and MCP is available. Requires `StarterPlayer.AvatarJointUpgrade = Disabled`. |
| **Fallback** | Three.js / Playwright | `tools/gen_3js_audio.py` (+ external browser render) | When neither Blender nor Studio is available; emits `threejs/audio_schedule.json` from `plan.json` + `words.json`. |

## Module Table

| Module | Stage | Inputs | Outputs | Key flags |
|---|---|---|---|---|
| `tools/itt_config.py` | Config helper | `--work`, `ITT_WORK`, `ROBUX_WORK`, `<work>/episode.json` | Resolved `ROOT`, `DEFAULT_WORK`, `work`, loaded config dict, Luau place path | `resolve_work()`, `load_episode()`, `resolve_place_file()` |
| `tools/gen_voice.py` | Voice (TTS) | `<work>/episode.json` (`cast`), `<work>/audio/lines_txt/*.txt`, `models/kokoro-v1.0.onnx`, `models/voices-v1.0.bin` | `<work>/audio/lines/<slug>.mp3`, optional `<work>/audio/voice_samples/sample_<voice>_x<tape>.mp3` | `--work`, `--slugs a,b`, `--force`, `--samples`, `--voices`, `--tape` |
| `tools/qa_transcribe.py` | Alignment | `<work>/audio/lines_txt/*.txt`, `<work>/audio/lines/<slug>.mp3` | `<work>/audio/words.json` | `--work`; prefers `stable-ts` (`stable_whisper`) if installed, else `faster-whisper` `base.en` CPU int8 |
| `tools/build_plan.py` | Voice clock | `<work>/episode.json` (`scenes`), `<work>/audio/words.json` | `<work>/plan.json` (`lines`, `scenes`, `total`, `local_totals`) | `--work`; start 0.2s, intra-scene gap 0.22s, inter-scene gap 0.45s, scene tail +0.30s |
| `tools/gen_audio.py` | Audio assets | `<work>/plan.json` | `<work>/audio/beds/*.wav` (9), `<work>/audio/sfx/*.wav` (13) — 48 kHz mono 16-bit | `--work` |
| `tools/qa_gate.py` | QA gates | Lines, `words.json`, `plan.json`, `frames/`, `renders/<output>` | `<work>/qa/G1_script.txt`, `G2_voice.tsv`, `G4_render_counts.tsv`, `G5_audio_loudness.txt`, `G6_probe.txt`, `G6_line_onsets/onsets_sheet.png` | `--work`, `--gates G1,G2,G4,G5,G6` |
| `tools/assemble.py` | Assemble | `<work>/episode.json`, `plan.json`, `audio/words.json`, `audio/lines/*.mp3`, `audio/beds/*.wav`, `audio/sfx/*.wav`, `frames/` | `frames_final/*.jpg`, `audio/{stem_voice,stem_bed,stem_bed_ducked,mix_pre,master}.wav`, `renders/<output_name>` | `--work`, `--audio-only`, `--video-only`, `--skip-captions`, `--caption-mode pop\|chunk`, `--no-duck`, `--allow-partial` |
| `tools/make_anime_faces.py` | Asset gen | — | `assets/blender/faces/<color>_<expr>[_bandage].png` (90) | `--colors`, `--bandage-colors` |
| `tools/make_faces.py` | Legacy asset gen | — | `faces/{m,f}_<expr>.png` (28) in cwd | none |
| `tools/overlays.py` | 2D overlays | — | `assets/blender/overlays_preview/*.png` (8 RGBA previews at 1080×1920); 8 primitives + `render_overlay_frame` | none |
| `tools/blender/build_assets.py` | Asset gen | — | `assets/blender/{rigs,world,vfx,sets}.blend` | run via `blender --background --python tools/blender/build_assets.py` |
| `tools/blender/animations.py` | Animation lib | Imported by `render_blender.py` | 20 character anims, face timeline builder, 8 camera presets | none (library) |
| `tools/blender/render_blender.py` | Primary render | `<work>/episode.json` (`blender` block), optional `<work>/plan.json`, shared packs | `--stills-only`: `<work>/stills/<shot>.jpg`; full: `<work>/frames/%06d.jpg` (1080×1920 or 1920×1080) | `--work` (required), `--aspect 9:16\|16:9`, `--scenes S1,S2` (shot IDs), `--stills-only`, `--samples 24` |
| `tools/stills.py` | Secondary Studio | `<work>/episode.json` (`places`), `<work>/luau/*.lua`, `tools/luau/robux_lib.lua` | `<work>/stills/<place>/<label>.jpg`, `<work>/stills/<place>_sheet.png` | `--work`, positional `place [labels...]`, `--save` |
| `tools/render.py` | Secondary Studio | `<work>/episode.json` (`places`, `cams`), `<work>/plan.json`, Luau place files | `<work>/frames/%06d.jpg` (resumable; skips existing >1 KB) | `--work`, `--scenes S1,S2`, `--fps` |
| `tools/studio_client.py` | Secondary Studio | Roblox `StudioMCP` binary | Stdio JSON-RPC client (`StudioMCP`) | run as script to print server + studio |
| `tools/gen_3js_audio.py` | Fallback audio schedule | `<work>/episode.json` (`threejs_seg2scene`), `plan.json`, `words.json` | `<work>/threejs/audio_schedule.json` | `--work` |
| `tools/luau/robux_lib.lua` | Secondary Studio lib | Loaded into `ServerStorage.RobuxLib` | Shared R6 builder/poser/signs/meters/daylight API | n/a |

## Config Helper (`tools/itt_config.py`)

- `ROOT` — repo root (`tools/` parent).
- `DEFAULT_WORK = ROOT / "episodes" / "01-mini-tear-tax"`.
- `resolve_work(work_arg)` — precedence: CLI `--work` → `ITT_WORK` env → `ROBUX_WORK` env (legacy) → `DEFAULT_WORK`; relative paths resolve against `ROOT`.
- `load_episode(work)` — loads `<work>/episode.json`, raising `FileNotFoundError` pointing at `templates/episode.json`.
- `resolve_place_file(work, rel_or_abs)` — absolute path, else `<work>/<rel>` if present, else `<ROOT>/<rel>`.
- Adds `/opt/homebrew/bin` and `/usr/local/bin` to `PATH` when missing (headless shell `ffmpeg`/`ffprobe` resolution).

## Setup Notes

- **Python venv**: create `.venv` and `pip install -r requirements.txt`.
- **Kokoro TTS models** (not committed; `models/` is gitignored):
  - `models/kokoro-v1.0.onnx`
  - `models/voices-v1.0.bin`
  `gen_voice.py` loads these exact paths relative to repo root.
- **System binaries**: `ffmpeg` and `ffprobe` on `PATH` (Homebrew paths are auto-added); macOS fonts used by `assemble.py` (`Arial Black.ttf`) and `overlays.py` (Arial/Helvetica).
- **Blender**: Blender 5.x recommended (4.x fallback supported by `render_blender.py`); invoke headless `blender --background --python ... -- <args>`.
- **Alignment**: `faster-whisper` is required; `stable-ts` is optional and auto-preferred by `qa_transcribe.py` when installed.

## Known Implementation Caveats

- **`gen_audio.py` scene-ID coupling**: `bed_numbers` and `bed_piano_soft` are full-length (`plan.total + 1.0`) and sliced by scene `g0` during assembly. The remaining 7 beds are sized from hardcoded scene IDs: `bed_ukulele` → `S2`, `bed_violin` → `S3`, `bed_drone` → `S4`, `bed_organ` → `S5`, `bed_club` → `S7`, `bed_riser` → `S9`, `bed_jingle` → `S12` (fallback 5.0s). If an episode lacks a referenced scene ID, the generator falls back to `min(total + 1.0, 30.0)`; rename beds/scenes deliberately or regenerate with matching IDs.
- **`assemble.py` mirrors the episode aspect**: resolution follows `episode.json -> blender.aspect` (`9:16` = 1080×1920, `16:9` = 1920×1080); frames are scaled/cropped to that size, and overlays/captions compose for both.
- **`qa_gate.py` G3 is manual**: there is no G3 runner in `runners`; requesting `G3` prints `G3 SKIP (unknown gate)`. Visual still review is manual (see `skills/in-this-town/references/qa.md`).
- **`qa_gate.py` G6 onset timing is approximate**: onset timestamps are derived from a gapless timeline built from `plan.json` scene durations (`g1 - g0`), scaled to the actual MP4 duration, with line offsets `ln.g0 - seg.g0`. Because scene gaps are removed in assembly, the sheet is approximate — always verify scene-by-scene visually.
- **`overlays.py` is wired into assembly**: `assemble.py` merges `episode.json -> overlays[]` with `<work>/choreo_events/*.json` cues and composites all 8 primitives (`charge_bar`, `hit_counter`, `price_badge`, `ranking_card`, `chapter_tag`, `speedlines_radial`, `speedlines_horiz`, `impact_flash`) before captions; `--skip-overlays` disables them.
- **`stable-ts` optional**: `qa_transcribe.py` attempts `import stable_whisper` and forced alignment; otherwise it uses `faster-whisper` `base.en` with `difflib` similarity (`similarity < 0.85` flagged `BAD` and reported in G2, but G2 only fails on WPM outside 252–267 or internal gaps `>= 0.80s`).
- **`gen_voice.py` outputs**: writes MP3s only — there is no `voice_meta.json`. Temp WAVs are written to `<out_mp3.parent>/.tmp/` and deleted after measurement; `PITCH-WARN` fires when `tape >= 1.25` and centroid ratio `< 1.12`; `WPM-WARN` outside 220–300. `--samples` writes `audio/voice_samples/sample_<voice>_x<tape>.mp3`.
- **`--scenes` ID semantics differ**: `render_blender.py --scenes S1,S2` takes **shot IDs** defined in `blender.shots`; Studio `render.py --scenes S1,S2` takes **scene IDs** from `episode.json`/`plan.json` (not numeric `1,2`).
- **`make_faces.py`**: generates the 28 `m_`/`f_` expression PNGs into a relative `faces/` directory; it does not generate `screen_face.png` (those 3 `screen_*.png` files are legacy references copied into `faces/`).
- **`assemble.py` font path**: hardcodes macOS `/System/Library/Fonts/Supplemental/Arial Black.ttf`; on Linux/CI caption rendering requires an equivalent font path patch.
