# Voice and Music Recipes

Evidence first, house mapping second. Sources: live inthistown.io voice tests + 8-film forensics `[measured]`, public engine/skill `[documented: repo]`, our tools (`tools/gen_voice.py`, `tools/build_plan.py`, `tools/assemble.py`) and [catalog](../assets/catalog.json) `[documented: local]`.

## 1. The 6 live voice tests (37-word probe) `[measured]`

Probe text: 37 words, 4 sentences, with `[beat]` / `[pause]` / `[long pause]` tags. Classic = 1.30× tape speed-up with rising pitch.

| Run | Voice / pace | MP3 dur | WPM incl. pauses | WPM excl. 1.75 s pauses | Median spectral centroid |
|---|---|---:|---:|---:|---:|
| `voice_classic13` | Classic (1.3×) | 9.83 s | 225.8 | 274.7 | 657 Hz |
| `classic_faster` | Classic Faster (1.4×) | 9.23 s | 240.5 | 296.8 | 707 Hz |
| `emma_normal` | Emma Normal | 12.10 s | 183.5 | 214.5 | 653 Hz |
| `emma_classic` | Emma Classic (1.3×) | 9.59 s | 231.6 | 283.3 | 814 Hz |
| `kid_classic` | Kid Classic (1.3×) | 9.38 s | 236.7 | 291.0 | 498 Hz |
| `grandpa_classic` | Grandpa Classic | 9.81 s | 226.4 | 275.6 | 595 Hz |

Readings `[measured]`:

- Speed-up is pitch-rising tape (`asetrate`-style): Classic→Faster shrank duration ×0.939 (expected 1.3/1.4 = 0.929) and raised centroid 657→707 Hz. Emma Normal→Classic shrank ×0.792 (expected 0.769) and raised centroid 653→814 Hz. Faster = brighter, always.
- Film pace settles at **252–267 wpm incl. natural pauses (median ≈264)** — the house clock. Excl. inserted pause tags the same voice reads 275–297 wpm; budget scripts at 264 incl. everything (§6 of [story-patterns-and-hooks.md](story-patterns-and-hooks.md)).
- Bundle-documented source presets `[documented: site bundles]`: Classic ≈ `am_adam` base, Emma ≈ `bf_emma`, Kid ≈ `am_eric` high intonation, Grandpa ≈ `am_santa` unpitched. Not re-verifiable from audio alone `[inferred]` mapping below uses local Kokoro equivalents.

### Map to our local Kokoro presets `[documented: local catalog -> voice_presets]`

| Their preset | Their pace/feel | Our preset | Kokoro voice | speed / tape | Use for |
|---|---|---|---|---|---|
| Classic 1.3× (default narrator) | 264 wpm films, punchy | `narrator` | `am_adam` en-us | 1.05 / **1.30** | Default narration, every episode |
| Classic Faster 1.4× | brighter, frantic endings | `narrator` tape 1.40 (variant) | `am_adam` | 1.05 / 1.40 | Huss/chant endings, panic beats only |
| Emma (British, Normal→Classic) | warm female lead | `friend` | `af_nicole` en-us | 1.0 / 1.25 | Sister/friend dialogue lines |
| Kid Classic | high, small centroid | `hero` | `am_puck` en-us | 1.0 / 1.20 | Young hero/Toby lines (narrator still reads story) |
| Grandpa Classic | low, unpitched | `elder` | `am_michael` en-us | 0.98 / 1.05 | Grandpa/elder Toby, librarian |
| (authority figure) | clipped official | `authority` | `bm_george` en-gb | 0.98 / 1.10 | Mayor, inspector, clerk, manager |

Hard rules (project non-negotiables): local Kokoro only, fast/punchy delivery verified against reference before delivery, distinct voices per character role, never one flat voice `[documented: local project rules]`. Delivery check: after `tools/gen_voice.py`, confirm effective wpm ≈ 264 incl. gaps and centroid rose ≥ preset floor (`centroid_rise_min` in catalog).

## 2. Pause tags vs our fixed gaps `[measured]` `[documented: local]`

| Tag | Nominal added silence | Measured word gap | Our equivalent today |
|---|---:|---:|---|
| `[beat]` | 0.35 s | 0.375 s | Sentence-final `.` + intra-scene split |
| `[pause]` | 0.55 s | 0.576 s | Scene split at that line |
| `[long pause]` | 0.85 s | 0.874 s | Scene split + punctuation (`…`→ write as two short sentences) |

Our `tools/build_plan.py` inserts **fixed gaps: 0.22 s intra-scene, 0.45 s inter-scene, +0.30 s tail** `[documented: local]`. Consequences:

- A `[beat]` (0.35 s) ≈ inter-scene gap compressed; a `[long pause]` (0.85 s) is ~2× our inter-scene gap — simulate it with a **dedicated reaction shot/scene** (silent beat on face/interface) rather than dead air, or stack two scene splits.
- Their SRT omits pause tags and adds exactly the inserted silence (1.75 s total in probe) `[measured]`; our timing comes from forced alignment of generated lines, so write pauses as *structure* (line/scene breaks), not tags — the assembler cannot hear tags.
- Budget check: every `[long pause]` you intend costs ~0.4 s beyond default gaps ≈ 2 words. Keep ≤3 per 60 s episode.

Recipe: punchy default = continuous sentences (0.22 s). For dread/comedy timing: end line → new scene (0.45 s) → reaction close-up line. Never leave >0.9 s of pure silence except the pre-twist hold (and fill it visually).

## 3. Music: their 5 beds → our procedural beds `[measured]` `[documented]`

Envelope matching (40–200 Hz) identified each film's bed against the five public 45 s bed files at high confidence `[measured]`:

| Their bed (file id) | Film label | Match corr. | Character | Our `bed_*` (catalog) | Use when |
|---|---|---:|---|---|---|
| `upbeat` | Dark pulse | 0.51–0.57 | driving pulse under dread | `bed_drone` + `bed_riser` (turn) | Creepy chase/countdown (#1, #9) |
| `suspense` | Eerie box | 0.88–0.89 | music-box unease | `bed_organ` (low) / `bed_drone` | Liminal/horror (#5, #9) |
| `sweet` | Warm piano | 0.73 | tender piano | `bed_piano_soft`, `bed_violin` | Wholesome payoff (#3, #8, #10) |
| `funny` | Quirky pluck | 0.84 | plucked comedy | `bed_ukulele`, `bed_jingle` | Absurdist comedy (#2, #7) |
| `huss` | Huss phonk | 0.82 | chant phonk | `bed_club` | Huss-format/chant endings only |

Mix/master `[measured]`: all 8 films **−14.05…−14.39 LUFS integrated, true peak −2.57…−4.03 dBTP, LRA 0.3–1.2 LU** — voice-forward, heavily controlled. Public engine defaults (bed ~21–22 dB under voice, ducked ≤45% under speech, loudnorm to −14 LUFS/−1 dBTP) `[documented: repo]`; site beds were "remade and louder" 2026-12-07 `[documented: bundle notes]`, so treat −21 dB as a floor, not gospel. Our delivery contract mirrors it: **−14.0 LUFS ±0.5, TP ≤ −1.0 dBTP, LRA ≤4.0** `[documented: local catalog -> conventions.delivery]`.

Story-following cues `[documented: town-story-skill music.md]` (6 cues): Open (rule→plants, quiet) → Trouble ~35% (pad/bass enters) → Drive (layering) → Hold ~64% (idea read almost bare, never silent) → Lift 72–87% (loudest second) → Home (last 5–15%, warm, clean cut). Map onto our single-loop beds by picking bed per *episode mood* and using `bed_riser` only at the turn — do not attempt 6-bed stitching per episode until assembly supports cue lists.

CC0 replacement note `[inferred]`: our 9 beds are procedural WAVs (no licensing surface). If swapping in CC0 tracks later, keep the five functions above (pulse/box/piano/pluck/phonk), loop ≥45 s, and re-verify −14 LUFS master; never use known commercial songs (trend evidence: 14/15 closely-read hits use no recognizable song `[documented]`).

## 4. Foley/SFX events → our 13 procedural SFX `[documented: repo]` `[inferred mapping]`

Public engine `foley.py` derives events from baked animation (visible-actor steps get surface-specific sounds by distance; impacts/flops/cloth on body events; whoosh only on place change; one ambience per set) from a 142-file library `[documented: repo]`. We compress to 13 catalog SFX (`sfx` list in catalog); cue types `word` / `scene` / `scene_end` / `local` `[documented: local]`.

| Visible event on screen | Their library behaviour | Our cue |
|---|---|---|
| Footsteps, scurry | `step_<surface>`, gain by gait/distance | *none by default* (too dense) — `squeak` for stylized sneak |
| Body fall / impact / landing | `bodyfall` + `punch_light`, cloth on flop/sit | `oof_rev` (fall), `drop` (object), `boom` (big impact only) |
| Takeoff / jump / pop-in | cloth + soft hit | `squeak` |
| Register / coin / price tick | story-placed ding | `ching` (compliment accepted, color-bank tick) |
| Door/phone/dial, alarm | story-placed | `dial`, `siren` (alarm beats only) |
| Glass/object break | — | `shatter`; paper/book `rip`; scratch `scratch` |
| Crowd reaction | gasps placed on events | `gasp` (single, on twist reveal) |
| Sad beat / sniffle | — | `sniff`; dog `puppy`; breath effort `oof_rev` |

Rules: SFX on *visible* events only, one effect at a time, punchline second stays clean (reaction ≥1 s hold). Per-event levels in mixed film audio are not separately measurable `[measured: limit]` — keep cues sparse and verify by ear/QA gate on the final render.

## 5. Captions: their styles → our assembler `[measured]` `[documented: local]`

Their burned captions: one word at a time, lowercase (Pop/Clean) or ALL-CAPS yellow (Yellow), baseline ≈55–63% of frame height, timed from word timings (median offset −0.03…+0.02 s vs ASR; SRT = 37/37 words one-per-entry) `[measured]`. "Chunk" (2–3 words) is the Studio-hit style documented in tutorial research `[documented: laSenu]`, not a site sample style.

| Style | Look | Words | Our mapping (`tools/assemble.py`) |
|---|---|---|---|
| `Pop` (site default; sink/snow-freeze/abandoned-lantern/huss) | Heavy rounded (Fredoka Bold), white, black stroke, pop 0.78→1.0 | 1 lowercase | `--caption-mode pop` (default), punctuation stripped, lowercased `[documented: local]` |
| `Clean` (last-train/underground-lab) | Lighter rounded sans, no pop | 1 lowercase | `pop` mode without scale animation (house variant — lighter weight) `[inferred]` |
| `Yellow` (woods-monster/ash-gold) | ALL-CAPS, yellow keywords (numbers/stress; red reserved) | 1 | `pop` + stress-word colouring (`stress` set in assembler) `[documented: local]` |
| `Chunk` (Studio hits) | Bold caps/rounded, keyword highlight | 2–3 | `--caption-mode chunk`, stress words tinted `[documented: local]` |

Safe zone (1080×1920 master) `[documented: local catalog]`: x 120–888, y 288–1248; caption centre **(504, 1140)**, max width 820 px. That y ≈ 59% of height matches their measured 55–63% band and keeps faces clear. Never centre captions mid-frame (vendor-tutorial default, contradicted by all measured hits `[documented]`).

Recipes: default episode = `pop`, 1 word, Yellow-tint only the rule's price/number word. Dystopian/Studio-feel episodes (#8) may use `chunk` 2–3 words. Verify on phone-size preview: caption change must land within ~0.1 s of the spoken word and never cover the face or the rule-interface object.
