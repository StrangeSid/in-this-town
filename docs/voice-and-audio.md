# Voice & Audio

Voice is the clock of every episode. Generate and align voice **before** locking shot timing, frames, or captions.

**Hard rule (Rule #285):** every episode uses the local Kokoro TTS setup with the fast, punchy tape-speed delivery of the reference videos — never a slower or default TTS voice. Verify rendered speech rate and pitch/centroid before delivery, and cast **distinct voices** for narrator vs characters (never one flat voice for everyone).

## Signal flow

```mermaid
flowchart LR
  T["audio/lines_txt/*.txt + cast"] --> V["gen_voice.py: Kokoro ONNX + tape resample"]
  V --> M["audio/lines/*.mp3"]
  M --> A["qa_transcribe.py: words.json"]
  A --> P["build_plan.py: plan.json"]
  P --> G["gen_audio.py: SFX + beds"]
  P --> X["render_blender.py: frames"]
  M --> S["assemble.py: mix + master.wav + MP4"]
  G --> S
  A --> S
  X --> S
```

## Kokoro casting & presets

- Local models only: `models/kokoro-v1.0.onnx` and `models/voices-v1.0.bin` (repo root, gitignored weights).
- Tape speed uses FFmpeg `asetrate + aresample` (pitch and tempo rise together); **never** use `atempo` (formant/time-stretch lock).
- `episode.json -> cast`: `{prefix: {voice, lang?, speed?, tape?, role?}}`. `gen_voice.py` resolves the **longest cast-key prefix** of each line slug. Keep line slugs prefixed with their speaker key (e.g. cast key `narrator` ↔ slug `narrator_01_hook`).

| Role | Kokoro voice | Lang | Base speed | Tape | Centroid rise target |
|---|---|---|---:|---:|---|
| `narrator` | `am_adam` | `en-us` | `1.05` | `1.30` | `>= 1.15x` (hard gate) |
| `hero` | `am_puck` | `en-us` | `1.00` | `1.20` | `>= 1.10x` |
| `friend` | `af_nicole` | `en-us` | `1.00` | `1.25` | `>= 1.12x` |
| `authority` / elder | `bm_george` (`en-gb`) or `am_michael` | `en-gb` / `en-us` | `0.98` | `1.05–1.10` | `>= 1.03x` |

- Earlier Ep1 work also cast `af_heart`, `am_echo`, and `af_bella`. Audition any replacement with `--samples` before locking it.
- `bm_george` / `bf_*` are en-GB voices: keep `lang` aligned with the voice prefix (`en-gb` for `bm_`/`bf_`, `en-us` otherwise).
- **Never reuse the narrator's voice for a character or vice versa.** Distinct timbre is part of the format; tape speed alone is not enough.

### `tools/gen_voice.py`

```bash
# Audition narrator/character candidates on the first line
.venv/bin/python tools/gen_voice.py --work "$W" --samples \
  --voices am_adam,am_puck,af_nicole,bm_george --tape 1.30

# Generate all lines (skips existing MP3s)
.venv/bin/python tools/gen_voice.py --work "$W"

# Regenerate specific lines
.venv/bin/python tools/gen_voice.py --work "$W" --slugs narrator_01_hook,hero_05_me --force
```

| Flag | Behavior |
|---|---|
| `--work` | Episode directory (required in practice; avoid relying on the default episode). |
| `--samples` | Auditions on the first `audio/lines_txt/*.txt` line; writes `audio/voice_samples/sample_<voice>_x<tape*100>.mp3`. |
| `--voices` | Comma-separated voices for `--samples` (default `am_adam,bf_emma,am_eric,am_puck`). |
| `--tape` | Tape factor for `--samples` (default `1.30`). |
| `--slugs` | Comma-separated line slugs to generate from the full run. |
| `--force` | Overwrite existing `audio/lines/<slug>.mp3`. |

Processing per line: Kokoro synth → trim leading/trailing silence (`silenceremove`) → `asetrate=round(sr*tape),aresample=48000` → 48 kHz mono MP3 (128 kbps). Raw/trim scratch files live in a work-local `.tmp` directory (replaces the legacy `/tmp/robux_*` paths).

Console output per line: `voice`, tape factor, raw → processed duration, WPM, and centroid ratio `c_out/c_raw`. Warnings:

- `PITCH-WARN`: `tape >= 1.25` and centroid ratio `< 1.12`.
- `WPM-WARN`: line WPM outside `220–300`.

`gen_voice.py` does **not** write `voice_meta.json`; the console output plus `audio/words.json` / G2 are the evidence.

### Tape-speed & centroid math

- Tape factor `k` resamples by `asetrate = round(sr * k)` then `aresample=48000`; duration divides by ~`k` and spectral content shifts up ~`k`.
- Spectral centroid ratio is measured with a 16 kHz mono decode, 1024-sample Hann window, 512 hop, median of nonzero frames: `centroid(processed) / centroid(trimmed raw)`.
- Classic narrator `x1.30` on `am_adam` must show ratio `>= 1.15x`. Character presets scale with tape: hero `x1.20 >= 1.10x`, friend `x1.25 >= 1.12x`, authority `x1.05–1.10 >= 1.03x`. The script's warn threshold (`< 1.12` at `tape >= 1.25`) is looser than the narrator target — confirm `>= 1.15x` yourself from the printed ratios.

## Forced alignment (`tools/qa_transcribe.py`)

```bash
.venv/bin/python tools/qa_transcribe.py --work "$W"
```

- Inputs: every `audio/lines_txt/<slug>.txt` and matching `audio/lines/<slug>.mp3` (missing MP3s are reported as `MISSING`).
- Aligner: `stable-ts` (`stable_whisper.load_faster_whisper("base.en", cpu, int8)` + `model.align`) when installed; otherwise fallback `faster-whisper base.en` (CPU int8) with `difflib` similarity against the script text. Audio is decoded to 16 kHz mono via FFmpeg.
- Output: `audio/words.json` (not `transcripts.json`):

```json
{
  "narrator_01_hook": {
    "script": "In this town, every apology drops a brick in your backpack.",
    "transcript": "...",
    "duration": 3.418,
    "similarity": 1.0,
    "words": [{"w": "In", "start": 0.042, "end": 0.21}]
  }
}
```

- Per-line warnings: `SIM<0.85` (script vs transcript) and `GAP>=0.80s` (internal silence). Similarity warnings do not hard-fail in code; review them before proceeding (misheard text usually means a typo, unusual proper noun, or clipped ending).

## Timing plan (`tools/build_plan.py`)

```bash
.venv/bin/python tools/build_plan.py --work "$W"
```

Reads `episode.json -> scenes` and `audio/words.json`; writes only `plan.json` (no `audio_plan.json` / `timing_plan.json`). Timing rules:

1. Global cursor starts at `0.2 s`.
2. Each line is trimmed to its speech span (`words[0].start` … `words[-1].end`): `g0 = cursor - ls`, `g1 = cursor + (le - ls)`.
3. After each line: `+0.22 s` intra-scene; `+0.45 s` after the last line of a scene.
4. Scene tail: `seg.g1 += 0.30 s`; next scene starts at `max(cursor, seg.g1 + 0.15)` (the `0.45 s` gap already covers tail + `0.15`).
5. Per-place local clock: `l0` = place cursor (starts `0`); `l1 = l0 + (g1 - g0)`; place cursor advances `l1 + 0.50 s` for the next scene using the same place.
6. `total` = final global cursor.

`plan.json` drives `render_blender.py` (shots whose `id` matches a scene render `floor(g0*fps)..ceil(g1*fps)`), `gen_audio.py` (bed lengths), `assemble.py` (timeline + SFX cue placement), and `qa_gate.py` (G4, G6). Full contract: [architecture.md](architecture.md#planjson-timing-contract) and [`schemas/plan.schema.json`](../schemas/plan.schema.json).

## Procedural SFX & beds (`tools/gen_audio.py`)

```bash
.venv/bin/python tools/gen_audio.py --work "$W"
```

Synthesizes deterministic 48 kHz mono 16-bit WAVs into `audio/sfx/` and `audio/beds/`; requires `plan.json` for lengths.

| Pack | Names (files add `.wav`) |
|---|---|
| 13 SFX | `boom`, `scratch`, `ching`, `drop`, `sniff`, `squeak`, `puppy`, `oof_rev`, `dial`, `siren`, `shatter`, `rip`, `gasp` |
| 9 beds | `bed_numbers`, `bed_piano_soft`, `bed_ukulele`, `bed_violin`, `bed_drone`, `bed_organ`, `bed_club`, `bed_riser`, `bed_jingle` |

Reference site bed moods: upbeat = Dark pulse, suspense = Eerie box, sweet = Warm piano, funny = Quirky pluck, huss = Huss phonk. In this pack, `bed_numbers` / `bed_piano_soft` are calm default beds; `bed_ukulele` / `bed_jingle` suit quirky/funny; `bed_drone` / `bed_violin` / `bed_riser` suit suspense/escalation; `bed_organ` / `bed_club` suit dramatic/huss energy.

**Legacy coupling:** `gen_audio.py` currently keys several bed lengths to Ep1 scene IDs `S2,S3,S4,S5,S7,S9,S12` (falling back to `min(total+1, 30) s` for missing IDs). `assemble.py` also special-cases `bed_numbers.wav` and `bed_piano_soft.wav` to slice from `seg.g0`. Tracked in [roadmap.md](roadmap.md); until fixed, check non-Ep1 bed loops/entry points in the final mix.

## Mix, ducking & loudness (`tools/assemble.py`)

```bash
.venv/bin/python tools/assemble.py --work "$W" [--caption-mode pop|chunk] [--skip-captions]
```

Mix pipeline (`build_audio`):

1. Decode each `audio/lines/<slug>.mp3` to 48 kHz mono WAV (`audio/decoded/`), cache by mtime.
2. Place each line on the voice bus at its output timeline start, trimmed to last word end + `0.3 s`.
3. Place each `beds` entry (`{scene, file, gain_db, max_dur?}`) at its scene start with `0.25 s` fade-in and `0.35 s` fade-out; `max_dur` caps the loop length (Ep1 bed special-case noted above).
4. Resolve `sfx_cues` against `plan.json` and `words.json`:
   - `word`: at matched word start in `slug` (`occ` selects occurrence, `offset` adds seconds)
   - `scene`: at scene start (+ `offset`)
   - `scene_end`: at scene end (+ `offset`)
   - `local`: at `scene_start + (local_t - scene.l0)`
5. Duck beds under voice with FFmpeg `sidechaincompress=threshold=0.035:ratio=8:attack=20:release=420`. `--no-duck` disables it for debugging only.
6. Sum voice + ducked beds + SFX; scale down only if peak `> 0.95`.
7. Two-pass `loudnorm=I=-14:TP=-1.5:LRA=4` with measured values (falls back to single-pass if parse fails) → `audio/master.wav`.

Final MP4 audio: AAC 160 kbps, 48 kHz, muxed by `assemble.py`; verified by G5/G6.

### Audio hierarchy & SFX placement

1. **Voice** leads the mix; beds sit roughly 11–12 dB below speech while voice is active (ducking).
2. **SFX accents** punctuate, never cover, words: `boom` on reveals, `ching` on money/counters, `drop` on object landings, `squeak`/`puppy` on cute beats, `shatter`/`rip` on breaks, `siren`/`dial` on authority/phone beats, `gasp`/`oof_rev` on reactions, `sniff` on crying, `scratch` on record-stop turns.
3. **Bed** sets mood per scene (`beds[]`), ducked under voice; keep `gain_db` consistent across scenes (around `-12`).
4. Put SFX on anchor words and transitions; avoid stacking multiple cues on one frame; cap `gain_db` so SFX stay under voice peak.

## Captions (burned in during assembly)

- Font: Arial Black (`/System/Library/Fonts/Supplemental/Arial Black.ttf`).
- Position: centered at `x = 504`, caption box center `y = 1140` (~59.4% H); maximum text width `820 px` (font auto-shrinks past that).
- Modes: `--caption-mode pop` (default; one word at a time, timed from `audio/words.json`) or `--caption-mode chunk` (2–3 word chunks).
- Highlights: `stress_words`, `names`, and numbers render yellow; base text white with dark outline.
- Keep text inside the universal safe box `x = 120..888`, `y = 288..1248`; avoid colliding with in-world signs or faces. Research reference bands: ~55–63% H (lower-third) and ~66–68% H (low placement/close-ups).
- `--skip-captions` produces clean plates for review/alternate captioning.

## Validation numbers

| Check | Target | Enforced by |
|---|---|---|
| Avg speaking pace | `252–267 wpm` | `qa_gate.py` G2 (hard fail outside range) |
| Reference site films | `252.4–267.2 wpm`, median ≈ `264` | Benchmark: [research-benchmarks.md](research-benchmarks.md) |
| Line WPM sanity | `220–300 wpm` | `gen_voice.py` `WPM-WARN` |
| Narrator tape / centroid | `x1.30`, centroid rise `>= 1.15x` | `gen_voice.py` prints ratios; `PITCH-WARN` at `< 1.12`; manual/G2 evidence |
| Internal line gaps | No gap `>= 0.80 s` | `qa_gate.py` G2 |
| Transcript similarity | `>= 0.85` recommended | `qa_transcribe.py` flag; `qa_gate.py` G2 reports `sim<0.85` count (not hard-fail) |
| Integrated loudness | `-14.0 ± 0.5 LUFS` | `qa_gate.py` G5 |
| True peak | `<= -1.0 dBTP` | `qa_gate.py` G5 (master ceiling `-1.5 dBTP`) |
| Loudness range | `<= 4.0 LU` | `qa_gate.py` G5 |
| Audio stream | AAC, 48 kHz, 160 kbps | `qa_gate.py` G6 |

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `PITCH-WARN` on narrator | Wrong voice/tape, or centroid measurement flat | Confirm `am_adam`, `tape: 1.30`, `speed: 1.05`; regenerate `--force`; verify printed ratio `>= 1.15x`. |
| `WPM-WARN` low on a line | Long line, too many pauses/commas, low speed | Split line, reduce `...`/commas, or use the role's standard speed/tape. |
| G2 avg WPM outside 252–267 | Cast too slow or lines unusually long/short | Adjust `speed`/`tape` within preset intent; re-check lines; align; rebuild plan. |
| G2 gap `>= 0.80 s` | Pause punctuation inside line (`...`, periods) inserted by Kokoro | Remove/shorten internal pauses or split into two lines/scenes. |
| `SIM<0.85` flag | Homophone, odd proper noun, clipped ending, wrong lines_txt | Fix spelling/punctuation in both `lines[]` and `lines_txt`, regenerate `--force`, realign, inspect transcript. |
| `No cast prefix ... matches slug` | Line slug prefix doesn't match any `cast` key | Prefix slug with its speaker key or add a longer cast key; keep `lines[].speaker` consistent. |
| `Missing audio/words.json` in plan/assemble | Alignment skipped | Run `qa_transcribe.py` before `build_plan.py` / `assemble.py`. |
| G5 loudness fail | Bed/SFX too loud, peak clipped, single-pass fallback | Lower `gain_db`, check SFX levels, keep ducking on, re-run `assemble.py`, re-check G5. |
| Captions drift from voice | Frame counts differ from plan timing | Ensure shot IDs match plan scenes and frames are complete (G4); reassemble. |
| Bed restarts/loops oddly on new episode | `gen_audio.py` Ep1 scene-ID lengths / `assemble.py` bed special-case | See [roadmap.md](roadmap.md); manually verify bed edits and compensate in mix or wait for refactor. |

Commands and stages: [workflow.md](workflow.md) · Gates: [qa-gates.md](qa-gates.md) · Script pacing: [story-format.md](story-format.md)
