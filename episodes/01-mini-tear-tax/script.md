# Script Sheet — "In This Town: Every Apology Drops a Brick"

Reference 30 s worked episode (hook-first variant, 18 lines, 122 words). Manifest: [`episode.json`](episode.json) · beat checker: `python3 scripts/beat_check.py episodes/01-mini-tear-tax`.

## Header

| Field | Value |
|---|---|
| Episode / slug | `01-mini-tear-tax` |
| Target runtime (s) | 30 s (≤ 90 s G1 cap) |
| Word budget @264 wpm (4.4 w/s) | 132 (±10%) |
| **G1 check** | words **122** ≤ 400 ✓ · est. runtime **27.73 s** ≤ 90.9 s ✓ |
| Rule (8–12 words, "In this town, …") | "In this town, every apology drops a brick in your backpack." (11 words, complete at 3.18 s) |
| Twist kind | hidden kindness + wording gap ("sorry never takes away" → it lifts a brick off someone else) |
| Tone / music arc | tender/funny → Open (`bed_numbers`) → Trouble (`bed_piano_soft`) → Hold → Lift → Home (`bed_piano_soft`, −15 dB) |
| Places (2–5) / POV narrator | `town`, `school`, `home` (3) / "I'm Mia, and I never say sorry." |

## Beat Sheet (11 beats, 122 words @264 wpm, hook-first: hook line 1, rule line 2)

`share = words / 122`; `time = words / 4.4 s`. Times are voice-only at 264 wpm (sentence gaps add ~5 s in post).

| # | Beat | Share | Time @264 | Words | Lines | Anchor word(s) | Draft |
|---:|---|---:|---:|---:|---:|---|---|
| 0 | Hook + frame 0 | 0–2.5% | 0.00–0.68 s | 3 | 1 | **sank** | My teacher sank. |
| 1 | The rule | 2.5–11.5% | 0.68–3.18 s | 11 | 2 | **brick / drops** | In this town, every apology drops a brick in your backpack. |
| 2 | How it works | 11.5–19.7% | 3.18–5.45 s | 10 | 3–4 | **wagon** | One sorry, one brick. / Ten sorries, you need a wagon. |
| 3 | Me + plant | 19.7–25.4% | 5.45–7.05 s | 7 | 5 | **never** | I'm Mia, and I never say sorry. |
| 4 | Plants (Life under the rule) | 25.4–41.8% | 7.05–11.59 s | 20 | 6–8 | **Finn / cat / red wagon** | My brother Finn says it all day. / He apologized to our cat. / He pulls his bricks in a red wagon. |
| 5 | **The trouble** (starts 41.8%) | 41.8–47.5% | 11.59–13.18 s | 7 | 9 | **tips** | Until one afternoon, the wagon tips over. |
| 6 | It gets worse | 47.5–63.1% | 13.18–17.50 s | 19 | 10–12 | **five hundred / pile** | Five hundred bricks spill onto the road. / "Sorry," Finn whispers to the bricks. / The pile climbs past his knees. |
| 7 | **The idea** (starts 63.1%, target 64%) | 63.1–72.1% | 17.50–20.00 s | 11 | 13 | **realized / takes away** | That's when I realized: sorry adds, but sorry never takes away. |
| 8 | **The turn** (twist; stressed "sorry" lands 77.9%) | 72.1–77.9% | 20.00–21.59 s | 7 | 14 | **hugged / sorry** | I hugged Finn and said, "I'm sorry." |
| 9 | **The payoff** (save + human beat) | 77.9–88.5% | 21.59–24.55 s | 13 | 15–16 | **dropped / rose** | A brick dropped into my pocket. / Finn's bricks rose out of his wagon. |
| 10 | **The new normal** ("Now" 88.5%, last line 7w) | 88.5–100% | 24.55–27.73 s | 14 | 17–18 | **both / every morning** | Now Finn apologizes for both of us. / I say sorry to him every morning. |

Totals: **122 words · 18 lines · median 7 w/line · max 11 · 2 quoted lines (11%) · last line 7 words**.
Bridge positions: Trouble starts 41.8% (window 20–45) · Idea starts 63.1% (target 64) · Twist starts 72.1% / stressed "sorry" completes 77.9% (target 74) · "Now" 88.5% (≥80) · G1 PASS.

## Plants & Payoffs (4)

| # | Plant (detail) | Planted in line | Paid off in line | Payoff type |
|---:|---|---:|---:|---|
| 1 | "I never say sorry" | 5 | 14, 18 | twist: she says it on purpose |
| 2 | Little brother Finn says sorry for everything | 6, 7 | 11, 16 | his bricks bury him, then leave |
| 3 | Red wagon | 8 | 9, 16 | trouble object → payoff object |
| 4 | "Apology drops a brick in **your** backpack" + "sorry never takes away" | 2, 13 | 14–15 | wording gap: her sorry adds a brick to *her*, which lifts one off *Finn* |

## Cast & Places

| Role | Name? | Cast key / voice | Signature look (fixed visual ID) | First line |
|---|---|---|---|---|
| Narrator | — | `narrator` · `am_adam` (en-us, speed 1.05, tape **1.30**) | unseen voice | 1 |
| Hero | Mia | `hero` · `af_nicole` (en-us, 1.0, tape 1.25) | `kid` archetype, `hair_ponytail`, dark eyes, `acc_backpack`, brown skin, yellow/blue outfit, red cap | 5 |
| Loved one | Finn | `friend` · `am_puck` (en-us, 1.0, tape 1.20) | `kid` archetype, `hair_spiky`, blue eyes, `acc_backpack`, light skin, white/red outfit, blue cap | 11 |
| Authority | Teacher | `authority` · `bm_george` (en-gb, 0.98, tape 1.10) | `dad` archetype, `hair_slick`, dark eyes, `acc_glasses` + `acc_tie`, slate torso | shot S1 (non-speaking) |

| Scene | Place | Mood / set | Story prop or anchor | Lines | Shot |
|---|---|---|---|---|---|
| S1 (14 s) | `town` | `day` / `set_town_street` | sinking teacher, backpack, red wagon; houses/trees/bench/car | 1–8 | S1 `push_in` |
| S2 (9 s) | `school` | `day` / `set_classroom` | desk, chairs, table, `prop_sign` (rule card), brick pile | 9–13 | S2 `orbit_subtle` |
| S3 (8 s) | `home` | `indoor` / `set_living_room` | sofa, table, TV stand, dog; brick lifting out of wagon | 14–18 | S3 `pull_out` |

Rule-as-interface object: **backpack / red wagon / bricks** — appears in 3 of 3 scenes (backpack S1, wagon & spill S2, bricks rising S3).

## Pre-Flight Checklist

- [x] Words **122** ≤ 400 and est. runtime **27.73 s** ≤ 90.9 s at 264 wpm; median **7** (≤ 9), max **11** (≤ 16).
- [x] Rule 11 words, heard by **3.18 s** (line 2, hook-first); frame-0 image: teacher sinking in town street.
- [x] Trouble **41.8%** (aim 35, window 20–45) · Idea **63.1%** (aim 64) · Twist **72.1% / 77.9%** (aim 74) · "Now" **88.5%** (≥ 80).
- [x] Last line **7 words** (≤ 12, aim 8), flips the rule; all 4 plants paid off.
- [x] Every line is showable (place/person/object/action + anchor word); banned-list clean (no dream, moral, part two, follow ask, stranger answer, new power).
- [x] Cast signature looks + 3 places filled; manifest `lines` and `audio/lines_txt/<slug>.txt` match exactly; slugs use cast-key prefixes; `scenes[].lines` ordered; 6 word-timed SFX cues all resolve.
- [ ] After voice: actual runtime ______ s, delivered wpm ______ (252–267); beats re-measured from `audio/words.json`; `scripts/beat_check.py` re-run.

## References

- [`docs/story-format.md`](../../docs/story-format.md) · [`templates/script_template.md`](../../templates/script_template.md) · [`templates/shot_card.md`](../../templates/shot_card.md) · [`README.md`](README.md)
