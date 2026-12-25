# Stage 4 — QA Gates & Visual Sign-Off

Canonical gate definitions: [`docs/qa-gates.md`](../../../docs/qa-gates.md). This reference mirrors `tools/qa_gate.py` exactly.

## Automated Gate Runner

```bash
python3 tools/qa_gate.py --work episodes/<NN-slug> --gates G1,G2,G4,G5,G6
```

Evidence is written to `<work>/qa/`; exit code is `1` if any requested gate FAILs. Default gates: `G1,G2,G4,G5,G6`.

## Gate Table (matches `tools/qa_gate.py`)

| Gate | Implemented? | Scope / input | Evidence file | Pass criteria |
|---|---|---|---|---|
| **G1** | Yes (`gate_g1`) | `audio/lines_txt/*.txt` | `qa/G1_script.txt` | Total words `<= 400` and estimated duration `<= 90.9 s` at `264 wpm` (`words / 4.4`). |
| **G2** | Yes (`gate_g2`) | `audio/words.json` | `qa/G2_voice.tsv` | Average WPM `252.0–267.0` and zero internal word gaps `>= 0.80 s`. **Warning only:** lines with `similarity < 0.85` are counted in the message (`sim<0.85=N`) and flagged in TSV, but do **not** fail G2 by themselves; regenerate misheard lines anyway. |
| **G3** | **Manual** (no runner) | Stills / shot previews | — | Requesting `G3` prints `G3 SKIP (unknown gate)`. Visually review every still (`stills/` or Blender `--stills-only` previews) with the checklist below. |
| **G4** | Yes (`gate_g4`) | `plan.json` + `frames/%06d.jpg` | `qa/G4_render_counts.tsv` | For every plan scene, expected frame indices (`g0..g1` inclusive) all exist in `frames/` and are `> 1000` bytes (no shortfalls). |
| **G5** | Yes (`gate_g5`) | `renders/<output_name>` | `qa/G5_audio_loudness.txt` | FFmpeg `loudnorm` analysis: integrated `-14.5 .. -13.5 LUFS` (`-14 ± 0.5`), true peak `<= -1.0 dBTP`, `LRA <= 4.0 LU`. |
| **G6** | Yes (`gate_g6`) | `renders/<output_name>` + `plan.json` | `qa/G6_probe.txt`, `qa/G6_line_onsets/<slug>_onset.jpg`, `qa/G6_line_onsets/onsets_sheet.png` | Probe confirms `1080x1920`, `h264`, `yuv420p` (rejects `yuvj420p`), `aac`, `48000 Hz`; extracts one thumbnail per line into a contact sheet. |

### G6 Onset-Sheet Timing Caveat

Onset timestamps are **approximate**: G6 builds a gapless scene timeline from `plan.json` scene durations (`g1 - g0`), scales it to the actual MP4 duration (compensating for scene gaps removed in `assemble.py`), and offsets each line by `ln.g0 - seg.g0`. Use the sheet to confirm every line has a matching, non-stale frame — do not treat it as exact frame-accurate sync.

## Visual Sign-Off Checklist (G3 / G6 Sheet / Final Watch)

- Every character face is sharp, unobscured by captions/props, and matches the spoken emotion.
- No Roblox `SpawnLocation` decal, floating/sunk feet, dark face-card shadows, or clipped signs.
- Captions stay inside `x = 120..888`, `y = 288..1248`; captions center `(504, 1140)`, max width `820 px`, no overflow/orphan wraps.
- Scene cuts land on line onsets or intentional beat pauses — no previous-scene frame lingering over a new line.
- In-world rule props/signs are readable in ~0.5 s and fully inside frame.
- Pacing matches the fast reference style; no slow stretches or dead air; music sits under voice.

## 7-Point Anti-Pattern Gate (pre-render stills)

Before approving `--stills-only` previews (Blender) or Studio stills, verify every shot against:

1. **Clean sightlines** — zero foreground arms, poles, furniture, or props crossing between camera and hero face/chest.
2. **Grounded contact** — every character's feet (`Z=0`) and prop base (`Z=0`) sit cleanly on the floor with zero clipping/sinking.
3. **Silhouette separation** — dark characters/outfits get rim lighting and a lighter or DoF-blurred background (`fstop 2.2–4.0`).
4. **In-world sign clearance** — any readable sign is 100% inside the safe zone, unobstructed by props/captions, and large enough to read in 0.5 s.
5. **Caption safe-zone** — burned-in subtitles stay in the dedicated lower-third safe zone (above Shorts UI chrome, below chests/signs; `y=1140`, max width `820`), with active-word highlight and max 2–4 words per beat.
6. **Shot variety** — never reuse the same camera angle/location for >2 consecutive beats; alternate wide, medium, OTS, close-up reactions with subtle camera pushes.
7. **Consistent stylized assets** — use `rigs.blend` archetypes, `world.blend` framed buildings/props, `sets.blend` sets, and `overlays.py` motion graphics; never raw un-beveled cubes or flat neon boxes.

## End-to-End Scene-by-Scene QA Rule

A passing gate table is necessary but **not sufficient**. Before delivering any cut:

1. Confirm `episodes/<NN-slug>/episode.json` has every scripted line slug and matching `audio/lines_txt/<slug>.txt`.
2. Confirm every line's MP3 exists and appears in `audio/words.json` and `plan.json` (no silently missing lines).
3. Verify all gates PASS (`G1,G2,G4,G5,G6`) and inspect `qa/G6_line_onsets/onsets_sheet.png`.
4. **Watch the final MP4 scene by scene**: confirm every scripted line is audible, every shot matches its line, no missing/failed renders, no stale frames, pacing is fast/punchy, and character identity reads consistently (signature look, no name overlays).
5. Confirm delivery spec: `1080x1920`, `30 fps`, `h264/yuv420p` TV range, `aac 48 kHz`, `-14 ± 0.5 LUFS`, `TP <= -1.0 dBTP`, `LRA <= 4.0`.

## Related Docs

- [`docs/qa-gates.md`](../../../docs/qa-gates.md)
- [`docs/workflow.md`](../../../docs/workflow.md)
