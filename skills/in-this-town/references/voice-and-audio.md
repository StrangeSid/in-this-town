# Stage 2 — Voice, Alignment & Audio Mix

Canonical audio rules live in [`docs/voice-and-audio.md`](../../../docs/voice-and-audio.md). All synthesis is **local Kokoro ONNX** — no cloud/network TTS.

## Kokoro Casting & Tape-Speed Signature

`tools/gen_voice.py` reads `episode.json -> cast`, matches the **longest cast-key prefix** of each line slug, creates a 24 kHz WAV, trims silence, and applies FFmpeg `asetrate=<sr*tape>,aresample=48000` (pitch-rising tape speed — never `atempo`) to a 48 kHz mono 128 kbps MP3.

| Role / preset | Kokoro voice | Lang | Base speed | Tape | Expected centroid rise | Pitch-warn threshold |
|---|---|---|---:|---:|---:|---|
| `narrator` | `am_adam` | `en-us` | 1.05 | 1.30 | ≥ 1.15x (hard requirement) | tape ≥ 1.25 & ratio < 1.12 |
| `hero` | `am_puck` | `en-us` | 1.00 | 1.20 | ≥ 1.10x | tape ≥ 1.25 & ratio < 1.12 |
| `friend` | `af_nicole` | `en-us` | 1.00 | 1.25 | ≥ 1.12x | tape ≥ 1.25 & ratio < 1.12 |
| `authority` | `bm_george` | `en-gb` | 0.98 | 1.10 | ≥ 1.03x | — |
| `elder` | `am_michael` | `en-us` | 0.98 | 1.05 | ≥ 1.03x | — |

Use distinct voices for narrator versus characters; never ship flat, unpitched narrator audio.

### `tools/gen_voice.py`

- **Flags**: `--work <episode>`, `--slugs a,b`, `--force`, `--samples`, `--voices am_adam,bf_emma,am_eric,am_puck`, `--tape 1.30`.
- **Inputs**: `<work>/episode.json` (`cast`), `<work>/audio/lines_txt/<slug>.txt`, `models/kokoro-v1.0.onnx`, `models/voices-v1.0.bin`.
- **Outputs**: `<work>/audio/lines/<slug>.mp3`; with `--samples`: `<work>/audio/voice_samples/sample_<voice>_x<int(round(tape*100))>.mp3`.
- **Temp files**: raw/trim WAVs are written under `<out_mp3.parent>/.tmp/` (`{stem}_raw.wav`, `{stem}_trim.wav`) and deleted after measuring — no shared `/tmp` collisions.
- **Actual outputs**: NO `voice_meta.json` is written. The script prints per-line `slug voice x<tape> raw->out wpm cent` plus `PITCH-WARN` (tape ≥ 1.25 and centroid ratio < 1.12) and `WPM-WARN` (outside 220–300 wpm), and a final `GENERATED total=... words=... avg_wpm=...` summary.
- **Audition**: `python3 tools/gen_voice.py --work <episode> --samples`.

## Forced Alignment — `tools/qa_transcribe.py`

- **Command**: `python3 tools/qa_transcribe.py --work <episode>` (run immediately after `gen_voice.py`).
- **Aligner**: prefers `stable-ts` (`stable_whisper.load_faster_whisper("base.en", device="cpu", compute_type="int8")`, `model.align(mp3, script, language="en")`) when installed; otherwise falls back to `faster-whisper` `base.en` CPU int8 with `beam_size=5, word_timestamps=True` and `difflib` transcript similarity.
- **Output**: `<work>/audio/words.json` — per slug: `script`, `transcript`, `duration`, `similarity`, `words: [{w, start, end}]`.
- **Flags**: prints `SIM<0.85` and `GAP>=0.80s`; lines with `similarity < 0.85` are listed under `BAD` and in `qa/G2_voice.tsv`. Fix spelling/punctuation or regenerate the slug when misheard; G2 itself fails only on WPM/gaps (see below).

## Voice-Clock Plan — `tools/build_plan.py`

- **Command**: `python3 tools/build_plan.py --work <episode>`.
- **Inputs**: `episode.json` (`scenes`), `audio/words.json`.
- **Algorithm constants**: cursor starts at `0.2 s`; each line is trimmed to `first word start .. last word end`; intra-scene gap `0.22 s`; inter-scene gap `0.45 s`; scene tail `+0.30 s`; after each scene `cursor = max(cursor, seg_g1 + 0.15)`; place-local cursor advances by `scene_dur + 0.50 s`.
- **Output**: `<work>/plan.json` — `lines{slug: {g0, g1, place, scene}}`, `scenes[{id, place, g0, g1, l0, l1, lines}]`, `total`, `local_totals{place: seconds}` (schema: `schemas/plan.schema.json`).

## Procedural Audio — `tools/gen_audio.py`

- **Command**: `python3 tools/gen_audio.py --work <episode>` (after `plan.json` exists).
- **Outputs** (48 kHz mono 16-bit WAV):
  - **13 SFX** in `audio/sfx/`: `boom`, `scratch`, `ching`, `drop`, `sniff`, `squeak`, `puppy`, `oof_rev`, `dial`, `siren`, `shatter`, `rip`, `gasp`.
  - **9 beds** in `audio/beds/`: `bed_numbers`, `bed_piano_soft`, `bed_ukulele`, `bed_violin`, `bed_drone`, `bed_organ`, `bed_club`, `bed_riser`, `bed_jingle`.
- **Scene-ID caveat**: `bed_numbers` and `bed_piano_soft` are full-length (`plan.total + 1.0`); the other beds are sized to hardcoded scene IDs (`S2` ukulele, `S3` violin, `S4` drone, `S5` organ, `S7` club, `S9` riser, `S12` jingle with 5 s fallback, else `min(total + 1, 30)`).

## Mix, Captions & Encode — `tools/assemble.py`

- **Command**: `python3 tools/assemble.py --work <episode>`; flags `--audio-only`, `--video-only`, `--skip-captions`, `--caption-mode pop|chunk`, `--no-duck`, `--allow-partial`.
- **Timeline**: gapless output timeline built from `plan.json` scenes; missing frames abort (`G4`) unless `--allow-partial`; zero-frame segments always abort.
- **Ducking**: FFmpeg `sidechaincompress=threshold=0.035:ratio=8:attack=20:release=420` on the bed stem driven by voice (disable with `--no-duck`).
- **Loudness**: two-pass `loudnorm=I=-14:TP=-1.5:LRA=4` (`linear=true`) → `audio/master.wav`; `-1.5 dBTP` ceiling keeps AAC output at `<= -1.0 dBTP`.
- **Captions**: Pillow captions in universal 9:16 safe box — max width `820 px`, centered at `x = 504`, vertical center `y = 1140`; `pop` (default, single-word pop scale `0.78 → 0.90 → 1.0`) or `chunk` (2–3 words). Stress words/names/numbers highlighted yellow `(255, 210, 0)`. Optional `end_card {text, duration}` clamped to `820 px`.
- **Encode**: `scale=in_range=full:out_range=tv,format=yuv420p`, `libx264`, `-pix_fmt yuv420p`, `-preset medium`, `-crf 17`, `aac 160k`, `-shortest` → `<work>/renders/<output_name>`. Output is always `1080x1920`.

## Exact Gate Numbers (G2 / G5)

- **G2 (`qa_gate.py`)**: average WPM `252.0–267.0`; internal gaps `>= 0.80 s` fail; `similarity < 0.85` count reported as warning-level (`sim<0.85=N`), not a G2 fail condition.
- **G5 (`qa_gate.py`)**: integrated `-14.5 .. -13.5 LUFS` (`-14 ± 0.5`), true peak `<= -1.0 dBTP`, `LRA <= 4.0 LU`.

## Related Docs

- [`docs/voice-and-audio.md`](../../../docs/voice-and-audio.md)
- [`schemas/plan.schema.json`](../../../schemas/plan.schema.json)
