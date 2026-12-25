# QA Gates

QA combines automated file checks (`tools/qa_gate.py`) with mandatory human/agent visual review. **Zero-skip rule (Rule #286):** fix every FAIL, inspect the onset sheet, and watch the final MP4 scene-by-scene before delivery. Never hand over an unverified render.

## Gate runner

```bash
# Final pass: all automated gates
.venv/bin/python tools/qa_gate.py --work "$W" --gates G1,G2,G4,G5,G6

# Default equals the line above; single gate example:
.venv/bin/python tools/qa_gate.py --work "$W" --gates G2
```

Evidence is written under `<work>/qa/`. G3 is manual (`--gates G3` is not implemented in the runner and reports SKIP).

| Gate | Scope | Evidence file | Hard pass criteria |
|---|---|---|---|
| **G1** | Script budget | `qa/G1_script.txt` | Sum of words in `audio/lines_txt/*.txt` `<= 400` **and** estimated runtime `<= 90.9 s` at 264 wpm (`4.4 words/s`). |
| **G2** | Voice & alignment | `qa/G2_voice.tsv` | From `audio/words.json`: average WPM `252–267`, zero internal gaps `>= 0.80 s`. Flags lines with transcript similarity `< 0.85` (reported, not hard-fail in code — review manually). |
| **G3** | Visual stills | *Manual* (no automated runner) | Every preview still passes the 7-point pre-render gate and visual quality review. Run `render_blender.py --stills-only` → `stills/<shot_id>.jpg`. |
| **G4** | Rendered frames | `qa/G4_render_counts.tsv` | For each `plan.json` scene, every expected frame exists in `frames/%06d.jpg`, size `> 1 KB`, zero missing. |
| **G5** | Final audio loudness | `qa/G5_audio_loudness.txt` | MP4 integrated `-14.0 ± 0.5 LUFS` (`-14.5..-13.5`), true peak `<= -1.0 dBTP`, LRA `<= 4.0 LU`. |
| **G6** | Format & A/V onsets | `qa/G6_probe.txt`, `qa/G6_line_onsets/onsets_sheet.png` | `1080×1920`, H.264 `yuv420p` (rejects `yuvj420p`), AAC 48 kHz; extracts one frame per spoken line to `qa/G6_line_onsets/<slug>_onset.jpg` + contact sheet for visual check. |

### Gate implementation notes

- **G1** counts `audio/lines_txt/*.txt` (not `episode.json`). Keep `episode.json -> lines[].text` byte-equivalent. Classic scripts over ~90.9 s cannot pass G1 as configured — split or explicitly revise the gate ([story-format.md](story-format.md#g1-alignment-note)).
- **G2** uses measured durations/word timings from `audio/words.json`; line-level `PITCH-WARN`/WPM warnings from `gen_voice.py` are not parsed by the gate. Confirm narrator centroid rise `>= 1.15x` from `gen_voice.py` output. Lines with `similarity < 0.85` are flagged only; inspect and fix heard-vs-script errors anyway.
- **G4** uses `plan.json` scene ranges (`expected_indices`). Missing files abort `assemble.py` unless `--allow-partial` (debug only, never final).
- **G5** probes the encoded MP4 (`loudnorm` measurement), so AAC encoding peaks matter; master ceiling is `-1.5 dBTP`.
- **G6** line-onset timing is approximate: it maps raw `g1 - g0` line spans onto the MP4 duration, so if rendered frame counts differ from plan timing the extracted frames can drift. Use the onset sheet as a visual spot-check and watch the full MP4 in Stage 9 to catch real sync issues.

## G3: manual visual review + 7-point pre-render gate

1. Render previews: `blender --background --python tools/blender/render_blender.py -- --work "$W" --stills-only`.
2. Inspect every still in `stills/<shot_id>.jpg` (open the folder or build a contact sheet).
3. Verify against the 7-point checklist below and the visual criteria:
   - Character identity is consistent with `blender.characters[id]` and distinct from background extras (Rule #284).
   - Faces show the emotion of the line; no closed/blink-only accidental midpoint; no floating accessories.
   - Captions planned for lower-third won't collide with signs/faces; sign text readable in 0.5 s.
   - Shot sequence reads as a story even muted (wide/medium/close rhythm).
4. Record findings in the handoff/sign-off block below.

### 7-point pre-render anti-pattern gate

1. **Clean sightlines** — zero foreground arms, poles, furniture, or props crossing between camera and hero face/chest.
2. **Grounded contact** — feet/prop bases at `Z = 0`, zero floor/clipping intersections.
3. **Silhouette separation** — rim light for dark characters/outfits plus lighter or DoF background (`fstop 2.2–4.0`).
4. **In-world sign clearance** — 100% inside safe zone, unobstructed by props/captions, readable in 0.5 s.
5. **Caption safe-zone** — lower-third, active-word highlight, 2–4 words max, above bottom UI, below chests/signs.
6. **Shot variety** — never reuse the same camera angle/location for more than 2 consecutive beats; alternate wide/medium/OTS/close-up with push-ins.
7. **Consistent stylised assets** — rigs/sets/world/overlays from the standard library; never raw un-beveled cubes or flat primary boxes.

## End-to-end visual QA (Stage 9, Rule #286)

Before delivering the MP4:

- [ ] **Watch the final MP4 scene-by-scene** from start to finish (not just stills or onset sheet). Audio on.
- [ ] **Presence check**: every scripted scene and every line is actually present in the cut (no missing, silent, duplicated, or skipped shots).
- [ ] **Pacing check**: voice speed/pitch matches the fast punchy reference (`252–267 wpm`, narrator tape `1.30x`); no dead air, no slow/default TTS cadence, cuts land on words.
- [ ] **Caption check**: every word legible, appears on the spoken beat, active-word/stress highlights correct, inside safe zone, no collision with faces/signs, no orphan wrapping.
- [ ] **Visual check**: all 7 anti-pattern points hold in motion (no popping, clipping, camera jumping through props, ungrounded feet, flickering faces).
- [ ] **Audio check**: voice leads, beds duck under speech, SFX accent correctly, no clipping/distortion, loudness passes G5.
- [ ] **Identity check (Rule #284)**: main/recurring characters are visually distinguishable and consistent; no name overlays needed.
- [ ] **Loop/ending check**: final frame holds `0.4–0.6 s`; no unwanted end card or "part two"/follow text.
- [ ] **Delivery spec check** below passes.

If any item fails, fix at the source stage and re-run the affected gates; do not deliver with caveats hidden.

## Delivery spec

| Property | Requirement | Verified by |
|---|---|---|
| Resolution / aspect | `1080×1920` (9:16 vertical) | G6 |
| Frame rate | `30 fps` | G6 (`r_frame_rate`) |
| Video | H.264 (`libx264`), `yuv420p`, TV range (`scale=in_range=full:out_range=tv`); reject `yuvj420p` | G6 |
| Audio | AAC, 48 kHz, 160 kbps | G6 |
| Loudness | Integrated `-14.0 ± 0.5 LUFS`, true peak `<= -1.0 dBTP`, LRA `<= 4.0 LU` | G5 |
| Safe zone | Faces/signs/props inside `x = 120..888`, `y = 288..1248`; captions centered `(504, 1140)`, max width 820 px | G3 + Stage 9 |
| Runtime | Fast variants ~30–90 s; classic up to 2:15 (G1 `<= 90.9 s` at 264 wpm unless split/re-gated) | G1 |
| Output path | `episodes/<slug>/renders/<output_name>` (default `final.mp4`) | `assemble.py` |

## Failing gate → fix map

| Gate failure | Fix |
|---|---|
| G1 words > 400 or est > 90.9 s | Trim script; split into fast 30/60/90 s cut or multi-part; keep lines + lines_txt synced. |
| G2 avg WPM outside 252–267 | Fix slow cast/tape settings (presets in [voice-and-audio.md](voice-and-audio.md)); tighten long lines. |
| G2 gap >= 0.80 s | Remove internal `...`/pause punctuation or split line. |
| G2 `sim<0.85` flags | Correct text in `lines[]` + `audio/lines_txt`, regenerate slugs `--force`, realign. |
| G3 visual fail | Edit `blender.shots[]` / `characters` / cameras; re-run `--stills-only --scenes S#`; verify 7 points. |
| G4 missing frames | Re-render affected shots: `render_blender.py --work "$W" --scenes S#`; ensure shot IDs match plan scenes. |
| G5 loudness/peak/LRA | Lower bed/SFX `gain_db`, keep ducking enabled, verify no clipping; rerun `assemble.py` then G5. |
| G6 wrong resolution/pix_fmt/audio | Always encode via `assemble.py` (TV-range yuv420p, AAC 48 kHz); never deliver raw `yuvj420p` or 16:9 output. |
| Onset/visual drift | Align frame counts with `plan.json` (G4), re-assemble, re-check onset sheet + full watch. |

## Sign-off template

Copy into the handoff report or episode notes after Stage 9:

```markdown
### QA Sign-off — <slug> — <YYYY-MM-DD>
- Output: episodes/<slug>/renders/<output_name> (duration <mm:ss>, 1080x1920 @ 30 fps, H.264 yuv420p, AAC 48k 160k)
- G1: PASS — <lines> lines, <words> words, est <s> s @264 wpm
- G2: PASS — avg <wpm> wpm, gaps>=0.8s: 0, sim<0.85: <n> (reviewed)
- Pitch: narrator <voice> tape <x> centroid <ratio>x (target >=1.15x)
- G3: PASS — stills reviewed (<n> shots), 7-point gate checked
- G4: PASS — <frames> frames, 0 missing across <scenes> scenes
- G5: PASS — I=<lufs> LUFS, TP=<db> dBTP, LRA=<lu> LU
- G6: PASS — format verified; onset sheet reviewed (<n> line frames)
- Stage 9 visual watch: PASS — all <n> scenes / <n> lines present; pacing, captions, identity, ending verified
- Notes/open gaps: <roadmap items or visual fixes deferred>
- Shared assets touched: <none | locked + released>
```

Related: [workflow.md](workflow.md) · [iteration-playbook.md](iteration-playbook.md) · [research-benchmarks.md](research-benchmarks.md#scorecard) · [`skills/in-this-town/references/qa.md`](../skills/in-this-town/references/qa.md)
