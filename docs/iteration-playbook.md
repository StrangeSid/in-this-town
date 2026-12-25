# Iteration Playbook

How to make a change and see it fast without rebuilding the episode. Core rules: edit data first (`episode.json`, `script.md`, `audio/lines_txt/*`), reuse previews/targeted renders, and only rerun stages whose inputs changed.

## Fast-loop matrix

| Change X | Edit Y | Command | Affected outputs | Gate |
|---|---|---|---|---|
| Line text / typo | `episode.json -> lines[].text` **and** `audio/lines_txt/<slug>.txt` | `.venv/bin/python tools/gen_voice.py --work "$W" --slugs <slug> --force` → `tools/qa_transcribe.py --work "$W"` → `tools/build_plan.py --work "$W"` → `tools/gen_audio.py --work "$W"` | `<slug>.mp3`, `audio/words.json`, `plan.json`, beds (lengths) | G1, G2; then re-render shifted shots (G4) |
| Add / remove / reorder lines or scenes | `episode.json -> lines[]`, `audio/lines_txt/*`, `scenes[]` | Generate new lines (above) → `build_plan.py` → `render_blender.py --scenes <ids>` → `assemble.py` | `audio/lines/`, `words.json`, `plan.json`, `frames/`, MP4 | G1, G2, G4, G5, G6 |
| Casting / voice preset | `episode.json -> cast` | `gen_voice.py --work "$W" --slugs ... --force` → `qa_transcribe.py` → `build_plan.py` | MP3s, `words.json`, `plan.json` | G2 + printed centroid/WPM; reassemble |
| Pause / pacing tweak | `audio/lines_txt/<slug>.txt` punctuation or split line | Regenerate line `--force` → align → plan | line MP3, `words.json`, `plan.json` | G2; re-render affected shots |
| One shot's set / props / camera / pose / expression | `episode.json -> blender.shots[]` | `blender --background --python tools/blender/render_blender.py -- --work "$W" --stills-only --scenes S3` → after approval `--scenes S3` → `assemble.py` | `stills/S3.jpg`, `frames/` for S3, MP4 | 7-point gate, G4, G5, G6 |
| Character look (hair / outfit / accessory / eyes) | `episode.json -> blender.characters.<id>` | `render_blender.py --stills-only` (all shots using that character) → `--scenes <ids>` → `assemble.py` | stills, affected frames, MP4 | 7-point gate, G4, G5, G6 |
| SFX cues / beds / gains | `episode.json -> sfx_cues`, `beds` | `.venv/bin/python tools/assemble.py --work "$W" --audio-only` (mix check) → `tools/assemble.py --work "$W"` | `audio/master.wav`, MP4 | G5, G6, listen |
| Captions / stress words / mode | `episode.json -> stress_words`, `names`, or `--caption-mode` | `.venv/bin/python tools/assemble.py --work "$W" --video-only` (reuses `audio/master.wav`) | `frames_final/`, MP4 | G6 + caption visual check |
| Captions off for visual review | — | `assemble.py --work "$W" --skip-captions` | caption-free MP4 | Use only for review, never deliver |
| Overlay / 2D graphic plan | `tools/overlays.py` (manual; unwired) | Inspect `assets/blender/overlays_preview/`; composite manually if needed | overlay PNGs | Roadmap item; verify safe zone |
| Manifest schema change | `episode.json`, `schemas/episode.schema.json` | Validate against schema / CI workflow | — | Schema validation |
| Asset pack change | `tools/blender/build_assets.py` (under lock) | `blender --background --python tools/blender/build_assets.py` | `assets/blender/*.blend` | Catalog episode + 7-point gate |

## Preview & targeted re-render tips

- **Always stills first.** `--stills-only` renders the midpoint frame of each shot into `stills/<shot_id>.jpg`; it is the fastest way to catch camera, clipping, lighting, and look issues before a full render.
- **`--scenes` takes scene/shot IDs.** In `render_blender.py` use comma-separated shot IDs (`--scenes S1,S2`), not `1,2`; the legacy Studio `render.py` uses the same plan scene IDs (`S1,S2`). Ensure shot IDs match `plan.json` scene IDs so timing carries over.
- **One-shot renders overwrite only their frame ranges.** Re-rendering `S3` writes the frames for `S3`; then `assemble.py` rebuilds `frames_final/` and the MP4 using existing audio (or `--video-only` if audio is unchanged).
- **Audio vs video split.** `assemble.py --audio-only` rebuilds stems + `audio/master.wav` and exits; `--video-only` skips audio building and re-captions/re-encodes from existing `audio/master.wav`.
- **Voice caching.** `gen_voice.py` skips existing `<slug>.mp3`; only use `--force` on lines that changed. `--samples` is cheap for auditioning new voices before touching episode lines.
- **Timing source of truth.** Once `plan.json` exists, changing scene order or adding/removing lines in `scenes[]` requires rerunning `build_plan.py`; any shot whose `id` matches a plan scene shifts automatically. Shots without matching plan IDs use their `duration` sequentially from 0 — avoid mixing matched and unmatched shots unless intentional.
- **Keep a clean baseline.** Before a risky staging rewrite, duplicate `episode.json` to `episode.json.bak` (local only, never commit) or rely on git history; `stills/` and `frames/` are disposable.
- **Still preview uses `auto_blink=false`; full render uses `auto_blink=true`.** A face that looks good in a still can blink on a given frame in motion — that's natural; check the final watch.

## Cost & time budget (indicative, local machine)

| Stage | Typical cost | Notes |
|---|---|---|
| Script + manifest edit | Minutes of human/agent time | Highest-leverage polish; validate before rendering. |
| `gen_voice.py` (per line) | Seconds per line | Skips cached lines. |
| `qa_transcribe.py` | Model load + seconds per line | First run downloads/loads `base.en`; CPU int8. |
| `build_plan.py` / `gen_audio.py` | Seconds | Pure Python/numpy; `gen_audio.py` writes 22 WAVs. |
| `--stills-only` | One frame per shot at `--samples 24` | Use `--scenes` to limit. |
| Full Blender render | Dominates wall time (~frames × samples) | Lower `--samples` only for internal previews; final uses 24. |
| `assemble.py` | Seconds to ~1–2 min | Per-frame ffmpeg crop + Pillow captions + libx264. |
| `qa_gate.py` | Seconds | ffprobe + onset frame extraction. |

## Failure recovery

| Symptom | Cause | Recovery |
|---|---|---|
| G4 `missing frames` | Full render interrupted, wrong `--scenes`, or shot id not matched to plan | Re-run `render_blender.py --work "$W" --scenes <failed ids>`; verify `plan.json` scene IDs equal `blender.shots[].id`. |
| `assemble.py` aborts on missing frames | Same as above; do not use `--allow-partial` for delivery | Render missing shots; rerun G4; reassemble. |
| Captions or SFX out of sync after script edit | Forgot `qa_transcribe.py` or `build_plan.py` after regenerating voice | Run align → plan → `gen_audio.py` (lengths) → re-render affected shots → reassemble. |
| `No cast prefix ... matches slug` | Renamed slug without cast key/prefix | Prefix slug with cast key or update `cast`; keep `lines[].speaker` synced; regenerate. |
| `PITCH-WARN` / G2 slow pacing | Wrong voice/tape or missing preset values | Restore cast preset ([voice-and-audio.md](voice-and-audio.md)), regenerate `--force`, re-align/plan. |
| Loudness/peak fails G5 | Bed/SFX too hot, clipping, `--no-duck` left on | Lower `gain_db`, re-enable ducking, check SFX gains; `assemble.py --audio-only` → full assemble → G5. |
| `yuvj420p` / format fail G6 | Encoded outside `assemble.py` or wrong pixel format | Always final-encode via `assemble.py` (TV-range `yuv420p`); 16:9 is unsupported until roadmap item lands. |
| Negative/odd frame counts, 16:9 render won't encode | Known gap: assemble always 1080×1920 | Render 9:16 for delivery; track [roadmap.md](roadmap.md). |
| Stale stills or frames after staging change | Old files remain in `stills/` / `frames/` | Re-run `--stills-only --scenes <id>` or delete `stills/<id>.jpg`; full render overwrites ranges. |
| `gen_audio.py` bed oddities on new episode | Ep1 scene-ID keying (`S2..S12`) & bed special-case | See [roadmap.md](roadmap.md); manually inspect bed entry/length in mix. |
| Blender error opening assets / version issue | Blender < 5.x or pack regenerated mid-render | Confirm Blender 5.x; never regenerate `.blend` packs while rendering (lock). |
| G3 / G6 visual check fails | Sightline, clipping, caption or face mismatch | Fix `blender.shots[]`/`characters`/captions; `--stills-only --scenes <id>`; re-render; reassemble; re-check. |

## Repository hygiene

The root [`.gitignore`](../.gitignore) excludes machine/generated scratch: `__pycache__/`, `*.pyc`, `.DS_Store`, `.venv/`, `models/` (local Kokoro weights), `episodes/*/audio/.tmp/`, `episodes/*/audio/**/.tmp/`, `episodes/*/audio/decoded/`, `episodes/*/audio/lines/`, `episodes/*/audio/voice_samples/`, `episodes/*/audio/words.json`, `episodes/*/audio/master.wav`, `episodes/*/audio/stem_*.wav`, `episodes/*/audio/mix_*.wav`, `episodes/*/frames/`, `episodes/*/frames_final/`, `episodes/*/renders/*.mp4`, `*.blend1`, `.pytest_cache/`, `*.swp`.

- **Always commit / share**: `episode.json`, `script.md`, `audio/lines_txt/*.txt`, `plan.json` (once reviewed), `stills/` previews for reference episodes, `audio/beds/` and `audio/sfx/` generated/custom WAVs when reproducibility is desired, `qa/` reports, `schemas/`, `templates/`, `tools/`, `assets/` (packs, faces, catalog), `skills/`, `docs/`, `scripts/`, `Makefile`, `requirements.txt`, CI, `episodes/README.md`, and small catalog/animation showcase assets.
- **Keep out of git**: `frames/`, `frames_final/`, generated voice lines (`audio/lines/*.mp3`), `audio/voice_samples/`, alignment output (`audio/words.json`), master/mix stems (`audio/master.wav`, `stem_*.wav`, `mix_*.wav`), decoded audio, `.tmp/`, and `models/`. `.gitignore` also excludes `episodes/*/renders/*.mp4`; for a requested release render use `git add -f` explicitly on that MP4 rather than committing renders by default.
- **Never commit**: secrets/tokens, machine-specific absolute paths, lock files claimed by another worker, `.blend1` backups, temp/decoded audio, forked tool copies (`tools_local/`).
- **Temp files stay inside the episode** (`episodes/<slug>/audio/.tmp/` or work-local temp dirs), not `/tmp` or another worker's folder.
- **Shared assets & locks (Rule #283):** check ownership before editing `tools/`, `schemas/`, `templates/`, `assets/`, `scripts/`; announce/lock before regenerating `.blend` packs; don't leave another agent's shared files modified or half-generated.
- **Makefile defaults**: `EPISODE` defaults to `episodes/01-mini-tear-tax` — always pass `EPISODE=episodes/<slug>` to `make` targets. `make render` uses `--samples 16`; final renders use `--samples 24`.

Related: [workflow.md](workflow.md) · [architecture.md](architecture.md) · [qa-gates.md](qa-gates.md) · [agent-playbook.md](agent-playbook.md)
