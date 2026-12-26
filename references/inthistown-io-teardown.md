# inthistown.io teardown — architecture, 8-film measurements, what to steal

Deterministic code+data animation rendered in Blender EEVEE — **not AI video generation** `[measured]` `[documented]`. Language models write/direct; a fixed engine draws. That split is why cast, captions, and frames stay exact and repeatable.

## Pipeline architecture

```mermaid
flowchart TD
    A["Browser UI (rule + style + length)"] --> B["Safety gate (refused words, screening, safeguard model)"]
    B --> C["Script writer (LLM, 264 WPM target)"]
    C --> D{"Free 5s highlight?"}
    D -->|"yes, signed-in"| E["Highlight path (Modal worker, scene director)"]
    D -->|"no, paid credits"| F["Full-film path (Codex + Blender agent system)"]
    E --> G["Director: plan.json (cast, set, word-anchored actions)"]
    F --> G
    G --> H["Plan checks (blocked, tiny, off-frame, facing away, weak hook)"]
    H -->|"fail: fix and recheck"| G
    H -->|"pass"| I["Kokoro voice (tape-speed pitch rise)"]
    I --> J["Force-align words: timings.json (master clock)"]
    J --> K["Animation bake (spring keyframes in Python)"]
    K --> L["Blender EEVEE render (24 fps, parallel segments)"]
    L --> M["Post (grade, one-word captions, SFX, music bed, loudnorm)"]
    M --> N["Storage + delivery (signed URLs, email link, history)"]
```

Stack facts `[documented]`: site/database/storage on Cloudflare; script via Claude through Inworld; highlights on Modal (selected lines to a second model for scene direction); full films on a separate Codex+Blender system; voice Kokoro on Modal. Job states: highlight `picking → directing → render`; full film `queued → render → uploading`. One logged real run: script ~20 s, storyboard 196 s (step later removed), 33.9 s film rendered in 306 s `[documented]`. Live script generations measured 11–31 s; 30 s targets → 132–143 words, 60 s → 245–284 words `[measured]`.

Key mechanism: **voice first, then everything hangs off word timings** `[documented]` `[measured]`.

- Kokoro presets sped up with rising pitch (`asetrate`-style): Classic/Emma/Kid ≈1.30×, Faster ≈1.4×, Grandpa ≈1.0–1.15×; pause tags ≈0.35/0.55/0.85 s `[measured]` `[documented]`.
- Forced alignment of the known script → `timings.json`; standalone voice tool returns MP3 + SRT with **exactly one entry per word** `[measured]`.
- Director emits `plan.json`: one beat per sentence, cast dictionary, set, and actions anchored to word index (`w8` = when the 9th word is spoken) `[documented]`.
- Automatic coverage inserts cuts so no shot exceeds **2.2 s**, cuts on action words; checker rejects shots over ~3 s and bad staging before render `[documented]`.
- Python computes spring motion (1.5–3-frame snaps, 7–20% overshoot); Blender EEVEE only draws PNG frames; preview 540×960, final 1080×1920 @24 samples, segments in parallel `[documented]`.
- Post: vivid grade, one-word Fredoka-bold captions from `timings.json` (word k start → word k+1 start, punctuation stripped, lowercased), foley on actions, bed ducked under voice, master −14 LUFS, libx264/AAC MP4 `[documented]` `[measured]`.

Caveat `[documented]`: the 8 public examples are curated renders (hand-written fixture plans; `sink` re-rendered from a real-run plan), so they show the engine ceiling, not verified one-click average quality `[inferred]`.

## The 8 sample films, measured

All 540×960, 24 fps, H.264 High/yuv420p, AAC 48 kHz stereo `[measured]`. 133 shots / 125 cuts across 165.8 s = **48.1 shots/min** `[measured]`.

| Film | Runtime | Shots | Cuts | Shots/min | Median shot | Close cov. (MCU+) | 2+ chars | Moving cam | WPM | LUFS | Bed | Captions | Weather / rule effect |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|---|
| `sink` | 33.88 s | 30 | 29 | 53.1 | 1.17 s | 46.7% | 46.7% | 46.7% | 263.9 | −14.39 | Dark pulse | Pop | — / sink into floor |
| `last-train` | 18.41 s | 17 | 16 | 55.4 | 0.96 s | 47.1% | 35.3% | 52.9% | 267.2 | −14.37 | Dark pulse | Clean | Storm rain / shadow double + timer |
| `woods-monster` | 19.33 s | 15 | 14 | 46.6 | 1.29 s | 46.7% | 53.3% | 73.3% | 263.9 | −14.24 | Eerie box | Yellow | Blood moon + fog / tall monster |
| `underground-lab` | 19.80 s | 16 | 15 | 48.5 | 1.21 s | 50.0% | 25.0% | 87.5% | 263.7 | −14.36 | Dark pulse | Clean | — / floor swallow + glitch + countdown |
| `snow-freeze` | 20.00 s | 14 | 13 | 42.0 | 1.42 s | 42.9% | 28.6% | 78.6% | 264.1 | −14.15 | Warm piano | Pop | Snow, dawn sky / turn to ice |
| `abandoned-lantern` | 19.54 s | 15 | 14 | 46.1 | 1.25 s | 60.0% | 6.7% | 86.7% | 264.1 | −14.12 | Eerie box | Pop | — / flickering lights + MIN countdown HUD |
| `ash-gold` | 18.43 s | 14 | 13 | 45.6 | 1.25 s | 28.6% | 42.9% | 64.3% | 263.7 | −14.05 | Quirky pluck | Yellow | Falling ash / turn to gold |
| `huss` | 16.42 s | 12 | 11 | 43.9 | 1.33 s | 58.3% | 41.7% | 75.0% | 252.4 | −14.38 | Huss phonk | Pop | Night court / party-vs-solo (no effect) |

All films: WPM 252.4–267.2 (median ≈264), LUFS −14.05…−14.39, true peak −2.57…−4.03 dBTP, LRA 0.3–1.2 LU `[measured]`. Bed identity per film was confirmed by envelope-matching the five public bed files against each mix (correlations 0.51–0.89, top match always the labelled bed) `[measured]`.

Sentence→shot mapping `[measured]`: a sentence is a beat of 1–5 shots, not one shot (e.g. `sink`: 16 sentences → 30 shots; opening rule sentence alone gets 2–3 shots in every film).

## Word-locked cuts, scale, camera moves

- **Cuts land on spoken words**: median distance from cut to nearest word onset **0.020–0.058 s** per film; 75–100% of cuts within 0.1 s `[measured]`. Caption changes likewise track word onsets (median −0.032…+0.019 s) `[measured]`.
- **Scale distribution** (133 shots, humanist classification) `[measured]`: wide WS/EWS 42.1% · MS 10.5% · MCU 32.3% · CU 13.5% · ECU 1.5%. Close coverage (MCU or tighter) = 47.4%; strict CU/ECU = 15.0%. 36.1% of shots contain 2+ characters.
- **Camera taxonomy** `[inferred]` from framing + motion index: push 63 · static-labelled 43 · handheld 12 · crane 7 · pan 3 · whip 2 · track 2 · orbit 1. 67.7% visibly moving; "static" stills carry engine drift/ease-out `[documented]`. House style: camera starts moving at frame 1, eases out, constant drift, beat punches ≈+12%, impact kicks `[documented]`.
- Lens feel: default vertical FOV ≈50°, low/ground hero ≈70–80°, flat group wides ≈30–35° `[documented]` (no intrinsics solved from pixels).

Shot templates observed `[measured]` `[inferred]` — frontal hero+rule hook, high/wide establishing, reaction punch-in, prop insert CU, low-angle hero/monster, high-angle geometry, two-shot/group dialogue. Recipes with this repo's parameters: [cast-and-staging-recipes.md](cast-and-staging-recipes.md).

## Cast, faces, sets

Reusable toy cast, not per-film generation `[documented]` `[measured]`. Same rigs/outfits recur across films:

| Identity | Visual signature | Seen in |
|---|---|---|
| `mia` | Yellow striped tee, blue shorts | `sink` lead |
| `red` (Leo/Max) | Red tee, blue jeans, spiky brown hair | `sink`, `huss` leads |
| `jax` | Blue hoodie, blond hair | `last-train` lead, lab cameo |
| `ivy` | Teal jacket/beanie, dark hair puffs | `woods-monster` lead |
| `nora` | Purple hoodie, dark hair | `underground-lab` lead |
| `skye` | Pink coat/hat, blond hair | `snow-freeze` lead |
| `theo` | Green jacket, dark skin | `ash-gold` lead |
| `zoe` | Pink top/shorts, blond hair | `huss` dancer |
| Adults | Lunch lady, scientist, mom, dad variants | `sink`, `underground-lab`, `woods-monster`, `ash-gold` |

- **Faces**: flat decals (dot eyes, brow strokes, mouth shapes); hard swap **1 frame before** the body reaction; no morph lip-sync `[documented]` `[measured]`. Vocabulary seen: neutral, grin/joy, worried, wide-eyed shock, stern, smug, sad/teary, sleepy, blank.
- **Costume/rule transforms are material swaps on the same rig**: ice-blue Skye, gold Dad/car, black shadow silhouette `[measured]` `[inferred]`.
- **Modular kitbash**: one living-room set (red sofa, blue-framed window, ceiling fan, warm cream light) recurs unchanged in `woods-monster`, `snow-freeze`, `ash-gold` `[measured]`; station/cafeteria/school kits repeat as motif templates. Site claims 23 places, 8 skies, 4 weathers (rain/snow/fog/ash all appear in the 8) `[documented]` `[measured]`.
- **Diegetic text does exposition for free**: `TOWN STATION`, `LAST TRAIN 23:59`, `TOWN LIMIT`, `MAPLE … SCHOOL`, HUD counters (`10/5/0`, `MIN 1/4/9/10`, `35/59/60`) `[measured]`.

## Public engine vs site fork vs this repo

| Dimension | Public `town-story-engine` (MIT) `[documented]` | Private site fork `[documented]` `[inferred]` | This repo (`in-this-town`) |
|---|---|---|---|
| Role | Open base engine: `plan.json` + `timings.json` → Blender | Product wrapper + extended fork (Blender 5.3 noted in bundles) | Local production pipeline, Blender-canonical |
| Animation | Python spring keyframes; Blender EEVEE draws; 24 fps | Same base + AI director / Codex agent plans, custom sets/effects | Config-driven shots in `episode.json`; poses/anims/faces from [../assets/catalog.json](../assets/catalog.json) |
| Sets/world | ~9 built sets; **no weather, no HUD overlays** | ~23 places claimed, 8 skies, weather (rain/snow/fog/ash), `screen_fx`/`counter`/`tint`/`looks` noted in bundles | 7 sets (`set_*`), 4 moods (`day`/`sunset`/`night`/`indoor`); no weather particles or dynamic HUD yet — see roadmap |
| Voice/timing | edge-tts default in repo (Kokoro/ElevenLabs optional); pocketsphinx force-align; pitch-preserving speed | Kokoro tape-speed (pitch-rising), one-word SRT export | Kokoro presets in catalog (`narrator`/`hero`/`friend`/`authority`/`elder`) with tape factors 1.05–1.30 |
| Captions | One-word, from `timings.json`, stripped/lowercase | Pop/Clean/Yellow (+none), same timing source | `stress_words`/`names` highlight + safe-zone contract in catalog |
| Delivery | Local files (`new/cast/voice/check/preview/final` CLI) | Cloudflare app: credits, queue, signed URLs, email, 1-year history | Local renders; gates in [../docs/roadmap.md](../docs/roadmap.md) + CI validation |

## Takeaways for our pipeline

Copy now (already supported by schema/catalog) `[inferred]`:

1. **Word timings are the master clock** — cuts, captions, action triggers, and SFX all anchor to word onsets, not sentence estimates. Target cut-on-word within ~0.06 s.
2. **Hard coverage ceiling**: cut at least every ~2.2 s; median shot ≈1.0–1.4 s; never open on an empty wide — rule action + big subject in shot 1.
3. **Face swap 1 frame before body reaction**; hold expressions, swap only on key words (max ~1 swap/shot).
4. **Kitbash reuse**: restage the same 2–5 sets from new angles; give every place 1–6 readable diegetic labels and 2+ people in ~40% of shots.
5. **Final mix**: −14 LUFS ±0.5, true peak ≤−1 dBTP, bed well under voice, ≈264 WPM tape-speed voice (catalog delivery contract).

Needs future asset/roadmap support (not in catalog/schema today) — track in [../docs/roadmap.md](../docs/roadmap.md): weather particles (rain/snow/fog/ash), dynamic HUD counters and screen effects, material tint transitions (ice/gold/shadow), emissive eyes. Overlay PNG generators exist in the catalog (`speedlines_radial`, `speedlines_horiz`, `charge_bar`, `hit_counter`, `ranking_card`) but assembly wiring is roadmap P1-3. Until then, stage effects with the static tricks in [cast-and-staging-recipes.md](cast-and-staging-recipes.md).
