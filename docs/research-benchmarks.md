# Research Benchmarks

> [!NOTE] Distilled guides in [`../references/README.md`](../references/README.md): [`inthistown-io-teardown.md`](../references/inthistown-io-teardown.md), [`viral-look-bible.md`](../references/viral-look-bible.md), [`story-patterns-and-hooks.md`](../references/story-patterns-and-hooks.md), [`voice-and-music-recipes.md`](../references/voice-and-music-recipes.md), [`open-source-ecosystem.md`](../references/open-source-ecosystem.md).

Evidence-based targets behind the pipeline's defaults. All figures below come from the production workspace's research archive (external to this repo; provenance only):

- `research/inthistown_architecture.md` — site pipeline, sample film measurements, script stats, voice/audio tests
- `research/research_youtube_look.md` — YouTube Shorts format/look study
- `research/research_reels_look.md` — Instagram Reels look study
- `research/research_lasenu_refs.md` — laSenu `roblox-in-this-town` reference extraction
- `research/brother-in-this-town-scripts.md` — reference script corpus

## Key findings

### Format & pipeline

| Finding | Evidence |
|---|---|
| Reference site output is **code + data rendered in Blender EEVEE**, not AI video | Site bundle/code (`BLENDER_EEVEE`, story pipeline); corroborated by measured frames. |
| 8 sample films are short HD-vertical exports: **540×960, 24 fps, H.264 High/yuv420p, AAC 48 kHz, 16.42–33.88 s** | Direct stream measurement of sampled films. |
| Site production uses Blender 5.3; parallel segment rendering (e.g. 3 jobs); preview 540×960 @ 8 samples vs final 1080×1920 @ 24 samples | Site code/reference notes. |
| YouTube study: **6/8** top hits use bespoke Blender-style 3D; always-moving camera, dense lived-in sets, signature hero outfit, faces act, lower-third captions, callback/loop endings, no end card | YouTube look study. |
| Reels top-grid skews **60–120 s, series-shaped**; frame 0 has a readable hero or giant concept (measured hero readable by 1.5 s in **11/12 hits vs 0/5 flops**) | Reels look study. |
| laSenu hits span **56–180 s**, median ~100 s | laSenu extraction. |
| Creator tutorial Reel (@inthisvillagestories, 2027-01-02): 1080×1920 @ 24 fps, 45.01 s, −14.2 LUFS, TP −1.8 dBFS, LRA 1.4 LU; stack named on screen as Claude + `town-story-engine` + Blender + Kokoro + Buffer | Download + ffprobe/ffmpeg `[measured]`; stack/prompts are creator claims `[documented]`. Explainer genre, not a story episode. |

### Shot grammar & framing

| Metric | Reference measurement |
|---|---|
| Shot count / cut rate | **133 shots**, **125 cuts** across 165.8 s = **48.1 shots/min** (per film 45.6–55.4) |
| Shot length | Median **0.96–1.42 s**, mean **1.08–1.43 s**, longest **2.71 s** |
| Word-locked cuts | Median **0.020–0.058 s** from word onset; **75–100%** of cuts within 0.1 s |
| Framing mix (133 shots) | **41.4%** wide/WS, **32.3%** MCU, **13.5%** CU, **1.5%** ECU, **10.5%** MS |
| Close coverage | MCU or tighter **47.4%**; strict CU/ECU **15.0%** |
| Multi-character shots | **36.1%** contain 2+ characters |
| Camera motion | **67.7%** visibly moving cameras |
| laSenu defaults | Shots **1.35–2.6 s**, strict close-ups **10–15%**, 2+ people **40–60%**, camera moving **68–96%**, saturation **0.45–0.75** |
| Explainer-Reel cut rhythm | 21 stage cuts in 45.01 s: median **1.24 s**, mean 2.14 s (card/slide cuts, not story shot grammar) | `[measured]` @inthisvillagestories tutorial Reel |

*Reconciling close-ups:* the reference 47.4% is "MCU or tighter"; strict CU/ECU is 15.0%, which matches laSenu's 10–15% strict close-up range. Both sources agree on a close-heavy but not close-up-only style.

### Voice & audio

| Metric | Reference measurement |
|---|---|
| Narration pace | **252.4–267.2 wpm**, median ≈ **264** (8 site films); live test ≈274.7 wpm excluding pause tags |
| Pitch signature | Kokoro tape-speed resampling; Classic = **1.30×**; speed/pitch hierarchy confirmed (Classic raises centroid) |
| Loudness | Integrated **-14.05 to -14.39 LUFS**, true peak **-2.57 to -4.03 dBTP**, LRA **0.3–1.2 LU** |
| YouTube study | **7/8** at **258–288 WPM**; **5/8** at -13.1 to -14.6 LUFS |
| laSenu defaults | **3.5–4.7 words/s**, music **8–12 dB** under voice |
| Site music beds (5 moods) | Upbeat = Dark pulse, suspense = Eerie box, sweet = Warm piano, funny = Quirky pluck, huss = Huss phonk |
| Tutorial-Reel voice-over | 164 words in 43.92 s = **224 wpm overall, 271 wpm speech-active**; 18 gaps **0.26–0.80 s**; continuous bed for 45 s at **gap RMS −18.6…−20.6 dB vs speech-window −16.7…−17.5 dB** (≈2–4 dB under mix, not 8–12) | `[measured]` @inthisvillagestories tutorial Reel; explainer genre — do not change `gain_db` beds defaults on this |

### Captions & safe zones

| Metric | Reference measurement |
|---|---|
| Site caption style | One **lowercase word at a time**, timed to voice; band **55–63% H**; 70–91% words detected; SRT vs ASR median error **0.048 s** |
| YouTube study | Lower-third / lower-middle, high contrast; one word (6/8) or 2–4 ALL-CAPS words with color highlights |
| laSenu | One-word caption band **y 0.50–0.62**; for CU/ECU use **y 0.65–0.72** or keep punch-in `<= 1 s`; safe box **x 120–900, y 240–1260** |
| Observed caption bands | ~55–63% H; ~66–68% H for low/close-up placements; 9:16 vertical crop matters |
| Tutorial-Reel captions | ALL-CAPS heavy condensed, **2–4 words per pop**, white fill + one yellow stress word, thick black outline; centred **≈70–74% H** (line height 3.3–4.7% H); phrase pop median **0.46 s** (79 band-change events) | `[measured]` @inthisvillagestories tutorial Reel |

### Script & story stats

| Metric | Reference measurement |
|---|---|
| Site library scripts (12) | **103–167 words**, **14–18 lines**, median **9 words/line**; 10/12 hook-first (hook line, rule on line 2) |
| Live site generator | 30 s prompt → **132–143 words**; 60 s prompt → **245–284 words** |
| Ending pattern | **7/8** hit on callback/cliffhanger/loop; no end card |
| Reels hook | Frame 0 hero/giant concept; big subject at frame 0 (or within ~2 s) |

### Creator self-report — swipe-away vs views `[documented]` (not independently verified)

@inthisvillagestories tutorial Reel (2027-01-02): scatter of own last 29 Reels plots views (y: 500/1000/1500 marks) against "people who swiped away" (x: 30–60%): ~50–60% swipe → **"155 typical views"**; **under 30% → "1,384 typical views"** (≈9×). Stated lever: "something moves in the first second"; also "two things to pick" (A/B comment bait) and "part number on the cover". Single creator, n=29, unlabeled points, self-reported → hypothesis for hook QA, not a benchmark. Matches our frame-0 / motion-at-start and G3-preview practice but **no scorecard change** is justified until independently reproduced.

## Scorecard

Configured targets vs measured reference:

| Dimension | Measured reference | Our configured target | Where enforced / documented |
|---|---|---|---|
| Delivery format | Site samples 540×960 @24 fps (preview/exports); Shorts standard 1080×1920 @30 fps | **1080×1920, 30 fps, H.264 yuv420p TV range, AAC 48 kHz 160k** | `assemble.py`, G6, [workflow.md](workflow.md#safe-zone--delivery-specs) |
| Runtime | Sample films 16.42–33.88 s; Reels 60–120 s; laSenu hits 56–180 s (median ~100 s) | Fast variants **~30–90 s**; classic up to **2:15**; G1 hard gate `<= 90.9 s` at 264 wpm (split or re-gate longer cuts) | G1, [story-format.md](story-format.md#format-targets) |
| Script length | Library 103–167 w; live gen 30 s = 132–143 w, 60 s = 245–284 w | 30 s template **122 w / 18 lines**; classic **200–300 w / 18–26 lines** | G1, story-format |
| Voice pace | **252.4–267.2 wpm**, median ≈264 | **252–267 wpm** average; `220–300` line sanity | G2, `gen_voice.py` |
| Narrator pitch | Tape-speed Classic **1.30×**, centroid rises | `am_adam` `1.30×` (base 1.05), centroid rise **>= 1.15×**; distinct character voices | `gen_voice.py` ratios, Rule #285, [voice-and-audio.md](voice-and-audio.md) |
| Loudness | **-14.05 to -14.39 LUFS**, TP **-2.57 to -4.03 dBTP**, LRA **0.3–1.2 LU** | **-14.0 ± 0.5 LUFS**, TP **<= -1.0 dBTP**, LRA **<= 4.0 LU** | G5 |
| Cut rhythm | 48.1 shots/min; median shot **0.96–1.42 s**; cuts **0.02–0.06 s** from word onset | One shot per line/beat; median shot ~**1–2.5 s**; cuts land on `plan.json` word-start `g0`; never repeat angle >2 beats | `plan.json`, 7-point gate #6, [animation-and-cinematography.md](animation-and-cinematography.md) |
| Framing mix | 41.4% wide, 32.3% MCU, 13.5% CU, 1.5% ECU, 10.5% MS; close 47.4%; strict CU/ECU 15.0%; 2+ chars 36.1% | Rotate wide/medium/OTS/close-up; target ~30–40% wide, ~30–35% MCU, ~15% CU/ECU, `>= 36%` 2+ character shots; moving camera on most shots | 7-point gate #6, animation doc |
| Camera motion | **67.7%** moving cameras (laSenu 68–96%) | Move camera on most shots (`push_in`, pans, `orbit_subtle`, `handheld`); use `static` only for holds | Camera presets, animation doc |
| Captions | One lowercase word, band **55–63% H**; SRT vs ASR median **0.048 s** | `pop` = 1 word (default) or `chunk` = 2–3 words; center `y = 1140` (**59.4% H**), max width 820 px; stress/name/number yellow | `assemble.py`, G6 + visual, [voice-and-audio.md](voice-and-audio.md#captions-burned-in-during-assembly) |
| Safe zone | laSenu **x 120–900, y 240–1260**; observed caption bands 55–63% / 66–68% H | **x 120–888, y 288–1248**; captions `(504, 1140)`, max 820 px | G3, 7-point gate #5 |
| Frame 0 hook | Big subject/hero at frame 0 or within 2 s; Reels 11/12 hits hero readable by 1.5 s | Hero + rule object readable at frame 0; no empty establishing shot | Story checklist, 7-point gate, stills review |
| Ending | 7/8 callback/loop/cliffhanger; no end card | Loop flip / cliffhanger law / in-story comment bait; final line flips rule; no end card | [story-format.md](story-format.md#ending-menu) |
| Music beds | 5 mood beds (Dark pulse, Eerie box, Warm piano, Quirky pluck, Huss phonk); 8–12 dB under voice | 9 procedural beds; ducked ~11–12 dB under voice; keep `gain_db` ≈ -12 | `gen_audio.py`, `assemble.py` |

## Target rationale notes

- **Why 30 fps at 1080×1920?** The site's sample files are 540×960 @ 24 fps previews/exports of a Blender pipeline whose final settings are 1080×1920 @ 24 samples; this repo standardises on 30 fps vertical delivery while keeping EEVEE quality settings and the fast shot grammar.
- **Why the 90.9 s G1 ceiling?** G1 was built for the 30–90 s trend variant: `<= 400` words at 264 wpm = 90.9 s. Classic scripts near 2:15 will fail G1 unless split or explicitly re-gated; this is intentional guardrail against slow, wordy cuts.
- **Why `<= -1.0 dBTP` stricter than reference?** Platform normalization ceilings; the reference films sit well below (-2.57 to -4.03 dBTP), so `-1.0 dBTP` leaves safe headroom while avoiding overly quiet masters. Master ceiling is set to `-1.5 dBTP` so AAC encoding stays under `-1.0`.
