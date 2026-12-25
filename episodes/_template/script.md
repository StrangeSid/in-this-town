# Script Sheet — "In This Town" episode

Fill every `______` before voice. Full craft rules: [`docs/story-format.md`](../../docs/story-format.md) · expanded template: [`templates/script_template.md`](../../templates/script_template.md).

## Header

| Field | Value |
|---|---|
| Episode / slug | ______ |
| Target runtime (s) | ______ (default ≤ 90 s; common 30 / 60 / 90) |
| Word budget @264 wpm (4.4 w/s) | ______ (= target s × 4.4, ±10%) |
| **G1 check** | words ______ ≤ 400? ☐ · est. runtime ______ ≤ 90.9 s? ☐ |
| Rule (8–12 words, "In this town, …") | ______ |
| Twist kind | ______ (wording gap · backwards on purpose · weakness is the tool · keeper is a victim · hidden kindness · cheat shown up · hand-over) |
| Tone / music arc | funny · eerie · tender → Open → Trouble → Drive → Hold → Lift → Home |
| Places (2–5) / POV narrator | ______ / "I'm ___, and …" |

## Beat Sheet (11 beats, rule-first clock)

Share of runtime; times shown for a 60 s / 264-word script (`time = share × target s`, `words = share × budget`).

| # | Beat | Share | @60s time | Word target | Anchor word(s) | Draft | ✓ |
|---:|---|---:|---:|---:|---|---|---|
| 0 | Hook line + frame 0 (0–1.5 s) | 0–3% | 0–1.8 s | ≤ 8 | ______ | ______ | ☐ |
| 1 | The rule (heard by ~3 s) | 0–3% | 0–3 s | 8–12 | ______ | ______ | ☐ |
| 2 | How it works (mechanism + cost) | 3–8% | 3–5 s | 8–20 | ______ | ______ | ☐ |
| 3 | Life under the rule (jokes) | 8–16% | 5–10 s | 20–40 | ______ | ______ | ☐ |
| 4 | Me (odd one out + loved one) | 9–20% | 6–12 s | 10–25 | ______ | ______ | ☐ |
| 5 | The plants (2–6 details) | 15–33% | 9–20 s | 20–45 | ______ | ______ | ☐ |
| 6 | **The trouble** (target 35%) | ≈35% | ≈21 s | 6–12 | ______ | ______ | ☐ |
| 7 | It gets worse (each try fails) | 35–62% | 21–37 s | 30–55 | ______ | ______ | ☐ |
| 8 | **The idea** (target 64%) | ≈64% | ≈38 s | 6–12 | ______ | ______ | ☐ |
| 9 | The turn (twist ≈74%) | 64–80% | 38–48 s | 20–40 | ______ | ______ | ☐ |
| 10 | The payoff (save + human beat) | 80–93% | 48–56 s | 15–30 | ______ | ______ | ☐ |
| 11 | The new normal ("Now…" + last line) | 93–100% | 56–60 s | 12–20 | ______ | ______ | ☐ |

Bridge totals: Trouble ______% · Idea ______% · Twist ______% · "Now" ______% · last line ______ words.

## Plants & Payoffs (2–6)

| # | Plant (detail) | Planted in line | Paid off in line | Payoff type (twist / joke / object) |
|---:|---|---|---|---|
| 1 | ______ | ______ | ______ | ______ |
| 2 | ______ | ______ | ______ | ______ |
| 3 | ______ | ______ | ______ | ______ |
| 4 | ______ | ______ | ______ | ______ |

## Cast & Places

| Role | Name? (≤1 per role, ≤4 named total) | Voice | Signature look (fixed visual ID) | First line |
|---|---|---|---|---|
| Hero / narrator | ______ | ______ | ______ | ______ |
| Loved one | ______ | ______ | ______ | ______ |
| Other 1 | ______ | ______ | ______ | ______ |
| Other 2 | ______ | ______ | ______ | ______ |

| Place | Mood / light | Story prop or anchor | Revisited from new angle? |
|---|---|---|---|
| ______ | ______ | ______ | ☐ |
| ______ | ______ | ______ | ☐ |
| ______ | ______ | ______ | ☐ |

Rule-as-interface object (counter, meter, sign, jar, wagon): ______ — appears in ______ of ______ scenes.

## Pre-Flight Checklist

- [ ] Words ______ ≤ 400 and est. runtime ______ ≤ 90.9 s at 264 wpm; median line ≤ 9 (aim 7), no line > 16.
- [ ] Rule 8–12 words, heard by ~______ s; frame-0 image defined.
- [ ] Trouble ______% (aim 35) · Idea ______% (aim 64) · Twist ______% (aim 74) · "Now" ______% (≥80).
- [ ] Last line ______ words (≤12, aim 8), flips the rule; plants (2–6) all paid.
- [ ] Every line is showable (place/person/object/action + anchor word); banned-list clean (no dream, moral, part two, follow ask, stranger answer, new power).
- [ ] Cast signature looks + places 2–5 filled; manifest `lines` and `audio/lines_txt/<slug>.txt` match; slugs use cast-key prefixes; `scenes[].lines` ordered.
- [ ] After voice: actual runtime ______ s, delivered wpm ______ (252–267); beats re-measured from `audio/words.json`; `scripts/beat_check.py` clean.

## References

- [`docs/story-format.md`](../../docs/story-format.md) · [`templates/script_template.md`](../../templates/script_template.md) · [`templates/shot_card.md`](../../templates/shot_card.md) · [`templates/plan_example.json`](../../templates/plan_example.json)
