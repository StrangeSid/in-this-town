# Stage 1 — Script & Story Structure

Canonical craft rules and beat definitions live in [`docs/story-format.md`](../../../docs/story-format.md). This reference summarizes the operational rules and the manifest line contract used by the tooling.

## Format Targets

- **Hard G1 gate**: total words `<= 400` and estimated runtime `<= 90.9 s` at `264 wpm` (`4.4 w/s`).
- **Classic sweet spot**: `200–300 words` across `18–26` short spoken lines; runtime `1:10–2:15` (tightest retention `1:20–1:45`). Shorter 30–60 s episodes are allowed as long as G1 passes.
- **Line length**: `6–18 words` per line (`2–5 s` spoken); median `<= 9` words (aim 7), no line `> 16`. Split sentences so camera cuts land every `2–4 s`.
- **Opening**: State the absurd rule immediately: `"In this town, …"` in the first `2–3 s` (8–12 words). Hook-first variant may put a result/hook line at 0–1.5 s with the rule on line 2, still heard by ~3 s.
- **Ending**: Last line `<= 12` words (aim 8) that flips the rule; `"Now…"` beat starts at `>= 80%` of runtime.

## Story Arcs

### 5-Beat Arc
1. **Hook & Rule (0–8 s, 1–2 lines)** — impossible rule + immediate visual proof (meter/sign/absurdity).
2. **Normal Life / Setup (8–25 s, 3–5 lines)** — protagonist (`Hero`) + close ally living under the rule; how people game or survive it.
3. **Escalation / Crisis (25–55 s, 5–8 lines)** — event makes the rule lethal/expensive/humiliating; raise stakes twice.
4. **Climax / Confrontation (55–85 s, 4–6 lines)** — authority/system enforces the rule; Hero faces impossible choice.
5. **Twist & Button (85–110 s, 2–3 lines)** — loophole, ironic reversal, or cliffhanger; punchy final line + `0.4–0.6 s` hold.

### 11-Beat Rule-First Clock (see `templates/script.md`)
- Beat 6 **Trouble** lands at ≈35% of runtime.
- Beat 8 **The idea** ("That's when I realized…") lands at ≈64%.
- Beat 9 **Twist** lands at ≈74% (64–80% window).
- Beat 11 **New normal** ("Now…") starts at `>= 80%`; 2–6 plants before trouble, every one paid off.

## Dialogue & Narration Rules

- **Narrator-led (`70–85%` of lines)**: fast, deadpan, slightly breathless third-person storytelling.
- **Character lines (`15–30%`)**: short punchy reactions (`3–10 words`) that let expressions carry the beat.
- **Concrete numbers**: exact prices, timers, counters (`$500 per tear`, `3 seconds left`) become in-world props/meters.
- **Zero filler / showable lines**: every line has a place/person/object/action and an anchor word for SFX or camera.
- **Banned list**: no dream, moral, part two, follow/like ask, stranger-answer twist, or new-power ending.

## Manifest Line Contract

Every spoken line has **two synchronized homes**:

1. **`<episode>/episode.json` -> `lines[]`**:
   ```json
   {"slug": "narrator_01_hook", "speaker": "narrator", "text": "In this town, every rule has a price.", "pause_after": 0.3}
   ```
   - `slug`: matches `^[a-z0-9_]+$`. The **longest cast-key prefix** of the slug (keys in `episode.json -> cast`) selects the voice (`narrator_*`, `hero_*`, `friend_*`, …).
   - `speaker`: cast key.
   - `text`: exact spoken text (punctuation controls Kokoro pauses).
   - `pause_after`: intended silence in seconds (`0.15–0.35` normal, `0.45–0.60` before twist/scene cut; note `build_plan.py` uses fixed plan gaps `0.22/0.45`).

2. **`<episode>/audio/lines_txt/<slug>.txt`**: plain text of the exact line, one file per slug. `gen_voice.py` and `qa_transcribe.py` read these files; `build_plan.py` consumes `audio/words.json` keyed by the same slugs.

3. **`scenes[]`**: `{"id": "S1", "place": "town", "lines": ["narrator_01_hook", "narrator_02_rule"]}` — defines order, scene grouping, and place-local timing in `plan.json`. Every slug in `scenes[].lines` must exist in `lines_txt/`.

## G1 Gate Command

```bash
# Automated G1 (counts audio/lines_txt/*.txt words; <= 400 words and <= 90.9 s @ 264 wpm)
python3 tools/qa_gate.py --work episodes/<NN-slug> --gates G1

# Story-structure beat checks (11-beat clock, headline metrics)
python3 scripts/beat_check.py episodes/<NN-slug>
```

## Related Docs

- Full craft guide: [`docs/story-format.md`](../../../docs/story-format.md)
- Fillable sheet: [`templates/script.md`](../../../templates/script.md)
- Expanded 186-line template: [`templates/script_template.md`](../../../templates/script_template.md)
