# `01-mini-tear-tax` — 30 s reference episode ("Every Apology Drops a Brick")

Worked reference for the 30 s "In This Town" format: 18 lines, **122 words**, est. **27.73 s** @264 wpm (≈30 s with sentence gaps), 3 scenes, 3 characters, hook-first (line 1 hook, line 2 rule).

## Files

| Path | Role |
|---|---|
| `episode.json` | Source of truth: cast, 18 lines, scenes S1–S3, music beds, 6 word-timed SFX cues, stress words/names, Blender characters + shots |
| `script.md` | Filled beat sheet (11 beats), plants/payoffs, cast/places, pre-flight checklist |
| `audio/lines_txt/<slug>.txt` | One file per manifest line; text must match `episode.json["lines"][].text` **exactly** after `.strip()` |
| `README.md` | This file |

No generated audio, stills, plans, or renders are committed yet. Everything under `audio/lines/`, `audio/words.json`, `plan.json`, `audio/beds/`, `audio/sfx/`, `stills/`, `frames/`, `frames_final/`, `qa/`, `renders/` is produced by the pipeline below.

## Manifest ↔ `lines_txt` sync contract

- `episode.json -> lines[]` declares `slug`, `speaker`, `text`, `pause_after`.
- `audio/lines_txt/<slug>.txt` is the TTS input read by `tools/gen_voice.py` (`tf.stem` = slug, file text = line).
- **They must match exactly (after `.strip()`)**, and every txt file must be declared in the manifest:
  - `python3 scripts/validate_episode.py episodes/01-mini-tear-tax` fails if a txt is missing, extra, or mismatched.
- Each slug begins with a cast-key prefix (`narrator_`, `hero_`, `friend_`); `gen_voice.py` picks the longest prefix (`narrator`, `hero`, `friend`, `authority`). `speaker` must be a cast key.
- `narrator` uses `tape: 1.30` (fast punchy delivery); hero 1.25, friend 1.20, authority 1.10.
- Word-timed SFX cues in `sfx_cues` reference a line slug + word; the word must appear in that line's text (case-insensitive).

## Checks (no dependencies beyond Python stdlib)

```bash
python3 scripts/validate_episode.py episodes/01-mini-tear-tax
# OK   01-mini-tear-tax  (0 errors, 0 warnings)

python3 scripts/beat_check.py episodes/01-mini-tear-tax
# PASS 01-mini-tear-tax  18 lines · 122 words · est 27.73s @264wpm  (8 pass, 0 warn, 0 fail)
```

## Full pipeline (from repo root)

Requires the project virtualenv (`.venv/bin/python`, Kokoro TTS / numpy / soundfile) and `ffmpeg` + `blender` on `PATH`.

```bash
EP=episodes/01-mini-tear-tax

# 1. Voice — Kokoro lines + tape speed -> audio/lines/<slug>.mp3
.venv/bin/python tools/gen_voice.py --work "$EP"
# 2. Align — Whisper word timestamps -> audio/words.json
.venv/bin/python tools/qa_transcribe.py --work "$EP"
# 3. Plan — voice-clock timings -> plan.json
.venv/bin/python tools/build_plan.py --work "$EP"
# 4. Audio — SFX + music beds + mix
.venv/bin/python tools/gen_audio.py --work "$EP"
# 5. Stills — 1 preview frame per shot -> stills/
blender --background --python tools/blender/render_blender.py -- --work "$EP" --stills-only
# 6. Render — full frames -> frames/
blender --background --python tools/blender/render_blender.py -- --work "$EP" --samples 16
# 7. Assemble — mix, captions, encode -> renders/01-mini-tear-tax.mp4
.venv/bin/python tools/assemble.py --work "$EP"
# 8. QA gates G1,G2,G4,G5,G6
.venv/bin/python tools/qa_gate.py --work "$EP"
```

Equivalent Make targets (override `EPISODE=` when not using the default):

```bash
make validate EPISODE=$EP
make beat EPISODE=$EP
make voice EPISODE=$EP
make align EPISODE=$EP
make plan EPISODE=$EP
make audio EPISODE=$EP
make stills EPISODE=$EP
make render EPISODE=$EP
make assemble EPISODE=$EP
make qa EPISODE=$EP
```
