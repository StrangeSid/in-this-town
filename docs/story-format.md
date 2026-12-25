# Story Format

The *In This Town* format is a fast, deadpan narrated rule-story: one absurd town rule, an ordinary narrator living under it, a trouble that weaponizes the rule, and a twist where the rule turns against itself.

- Worked 30 s example ("apology bricks": 122 words, 18 lines): [`episodes/01-mini-tear-tax/`](../episodes/01-mini-tear-tax/) and [`templates/script_template.md`](../templates/script_template.md)
- Blank artifacts: [`templates/script.md`](../templates/script.md), [`templates/shot_card.md`](../templates/shot_card.md)
- Stage reference: [`skills/in-this-town/references/script.md`](../skills/in-this-town/references/script.md)

## Format targets

| Dimension | Target | Hard limits / notes |
|---|---|---|
| Aspect / frame rate | 9:16 vertical, 1080×1920, 30 fps | — |
| Classic short runtime | 1:10–2:15; sweet spot 1:20–1:45 | `qa_gate.py` G1 hard gate: `<= 400` words **and** estimated runtime `<= 90.9 s` at 264 wpm (4.4 words/s). A classic script longer than ~90.9 s cannot pass G1 as configured — split it or explicitly adjust the gate. |
| Fast variants | ~30 s / ~60 s trend cuts | 130–280 words. Live site generator: 30 s → 132–143 words; 60 s → 245–284 words. |
| Word / line count | Classic 200–300 words, 18–26 lines; 30 s template 122 words, 18 lines | Reference site scripts: 103–167 words, 14–18 lines, median 9 words/line. |
| Line length | 6–18 words per line (2–5 s spoken) | One beat per line; split long sentences so shots can cut every 1–3 s. |
| Narration | First-person / omniscient deadpan, fast, punchy | Narrator ~70–85% of lines; character lines 15–30% (3–10 words). |

## 5-beat arc (classic ~110 s)

| # | Beat | Time | Lines | Job |
|---:|---|---|---|---|
| 1 | Hook & Rule | 0–8 s | 1–2 | State the town's impossible rule + immediate visual proof (sign, meter, absurdity). |
| 2 | Normal Life / Setup | 8–25 s | 3–5 | Introduce narrator ("Me") and one loved one living under the rule; show how people game or survive it. |
| 3 | Escalation / Crisis | 25–55 s | 5–8 | A sudden event makes the rule lethal, bankrupting, or humiliating. Raise stakes twice. |
| 4 | Climax / Confrontation | 55–85 s | 4–6 | Authority/system enforces the rule at peak tension; the narrator faces an impossible choice. |
| 5 | Twist & Button | 85–110 s | 2–3 | Rule turns against itself, loophole/ironic reversal/cliffhanger. Final line `<= 10` words (aim 8), flip the rule, hold `0.4–0.6 s`. |

## 11-beat rule-first clock

Percentages are shares of runtime. `time = share × target s`; `words = share × budget` (264 wpm ≈ 4.4 words/s). Source: [`templates/script_template.md`](../templates/script_template.md).

| # | Beat | Share | 60 s time | Words @264 | Lines | Requirement |
|---:|---|---:|---:|---:|---:|---|
| 0 | Hook + frame 0 | 0–3% | 0–1.8 s | `<= 8` | 1 | Result/strangest moment visible at frame 0. |
| 1 | The rule | 0–3% | 0–3 s | 8–12 | 1 | `"In this town, ..."`; heard by ~3 s. |
| 2 | How it works | 3–8% | 3–5 s | 8–20 | 1–2 | Mechanism + cost; one number or clock. |
| 3 | Life under the rule | 8–16% | 5–10 s | 20–40 | 3–5 | Role-people and jokes showing the rule's texture. |
| 4 | Me + loved one | 9–20% | 6–12 s | 10–25 | 1–2 | Odd one out + the person they love. |
| 5 | The plants | 15–33% | 9–20 s | 20–45 | 3–6 | 2–6 plants: habit, saying, object, rule wording. |
| 6 | The trouble | ≈35% (window 20–45%) | ≈21 s | 6–12 | 1 | The event that breaks normal life. |
| 7 | It gets worse | 35–62% | 21–37 s | 30–55 | 5–9 | Each try fails by the rule; count failures out loud. |
| 8 | The idea | ≈64% (window 50–75%) | ≈38 s | 6–12 | 1 | `"That's when I realized..."` — rule turned against itself. |
| 9 | The turn / twist | ≈74% (window 64–80%) | 38–48 s | 20–40 | 3–6 | Twist lands with the key word; rule used against itself. |
| 10 | The payoff | 80–93% | 48–56 s | 15–30 | 2–4 | Save + one human beat. |
| 11 | New normal | 93–100% | 56–60 s | 12–20 | 2–3 | `"Now..."` at `>= 80%`; last line `<= 12` words (aim 8), flips the rule. |

**Hook-first variant** (used by most site reference scripts): line 1 is the hook (`<= 6` words) shown on screen from frame 0; line 2 carries the `"In this town, ..."` rule and must be heard by `<= 3 s`. Pick one convention per script and keep the template header honest.

## Rule, plant/payoff, twist, ending

### The rule

- State it plainly as normal: `"In this town, [impossible rule]."` (8–12 words).
- It must be **showable** on screen (counter, meter, sign, jar, wagon, price board) and **countable** — use concrete numbers (`$500 per tear`, `3 seconds left`, `five hundred bricks`).
- Every line must add a new visual beat. Cut throat-clearing ("One day, he decided..." → "Then Tuesday happened.").
- The rule should be usable against itself in the twist; the rule-as-interface object should reappear in the payoff.

### Plants & payoffs

- Plant 2–6 concrete details before the trouble: a habit, a catchphrase, an object, and the rule's exact wording.
- Every plant must pay off; the catchphrase/object/rule wording usually returns in the turn or final line.
- Track them in the plants table in `templates/script.md`: plant detail → planted line → payoff line(s) → payoff type.

### 7 twist types

| Twist | Mechanism |
|---|---|
| Wording gap | The rule says X; a precise word in X lets the narrator do Y. |
| Backwards on purpose | The narrator follows the rule so literally/oppositely that the system breaks. |
| Weakness is the tool | The trait the town punishes becomes the lever that saves the narrator. |
| Keeper is a victim | The person/authority enforcing the rule is trapped by it too. |
| Hidden kindness | A hostile-looking act turns out to be protection or care. |
| Cheat shown up | The person gaming the rule gets exposed by the rule itself. |
| Hand-over | The narrator passes the burden/rule to someone else (or shares it). |

### Ending menu

- **Loop flip**: last line flips the opening rule / returns to frame-one object.
- **Cliffhanger law**: a new consequence of the rule lands as a final beat (no "Part 2" text).
- **In-story comment bait**: pose an in-world question that invites comments; **never** ask for likes/follows/subscribes.

### Banned (from script template)

`dream` reveal, moral/message ending, `part two` tease, follow/like ask, stranger explains the answer, new power granted at the end.

## Visual character identity (Rule #284)

- Give each character one **fixed visual signature** from the asset library: archetype + hair + eye color + one signature accessory + outfit color block. Keep it consistent across every shot and episode appearance.
- Narrator/hero and recurring cast must be **slightly but consistently distinguishable** from background extras (e.g. distinctive outfit color, accessory, hair silhouette). No name overlays — the audience recognizes characters by design.
- Cast table in `templates/script.md` records role → name (`<= 1` per role, `<= 4` named total) → voice → signature look → first line.

## Line & manifest contract

Each line needs synchronized representations:

1. `episode.json -> lines[]`: `{slug, speaker, text, pause_after?}` — canonical in this repo's templates/validator.
2. `audio/lines_txt/<slug>.txt`: exact text consumed by current voice/alignment/G1 tools. Keep byte-equivalent to `lines[].text`.
3. `episode.json -> cast`: `{prefix: {voice, lang?, speed?, tape?, role?}}`. `gen_voice.py` matches the **longest cast-key prefix** of the line slug; prefix each slug with its `speaker` key (e.g. `n01_s1` → cast key `n`).
4. `scenes[]`: `{id, place, lines: [slug, ...]}` — defines speaking order, plan timing, and Blender shot grouping.

| Field | Guidance |
|---|---|
| `slug` (episode dir) | Lowercase letters, digits, hyphens (`^[a-z0-9][a-z0-9-]*$`), e.g. `01-mini-tear-tax`. |
| `slug` (`lines[]`) | Lowercase alphanumeric + underscore (`^[a-z0-9_]+$`, per `assets/catalog.json`), prefixed with its cast/speaker key (`narrator_01_hook`, `hero_03_line`, `n03_s2`) so longest-prefix cast resolution is deterministic. |
| `speaker` | Cast key from `cast`. Distinct voice for narrator vs characters. |
| `text` | Exact spoken words. Punctuation guides Kokoro pauses; use `...` sparingly. |
| `pause_after` | Silence after the line (`0.15–0.35 s` normal; `0.45–0.60 s` before a twist or scene cut). Note: `build_plan.py` applies fixed gaps (`0.22` intra-scene / `0.45` inter-scene); line-level pause intent should also be reflected in the voice text or scene breaks. |

## G1 alignment note

- `tools/qa_gate.py --gates G1` counts words in `audio/lines_txt/*.txt` and checks `total_words <= 400` and `est_s <= 90.9` at 264 wpm.
- A 30 s script (~122–143 words) passes comfortably; a classic 100–135 s script (e.g. the old 271-word Ep1 at 129.7 s) fails the runtime estimate as configured. Plan classic episodes as a 90 s cut, a multi-part release, or explicitly revise the gate with a documented reason.
- G2 (voice pace) is measured on generated audio, not the script: target average 252–267 wpm (see [voice-and-audio.md](voice-and-audio.md)).

## Per-line QA table (script → shot cards)

For every line in `templates/script.md`, fill: words, place/person/object/action, anchor word, SFX/camera cue, beat %, showable? Use these rows to drive [`templates/shot_card.md`](../templates/shot_card.md) and the `blender.shots[]` staging entries. Keep one shot per line or per short beat so cuts land on speech.

## Writing checklist

- [ ] Frame 0 shows the hook image / rule object; no empty establishing nothing-shot.
- [ ] Rule is stated within the first 3 s; 8–12 words; showable and countable.
- [ ] 2–6 plants before trouble; every plant paid off; rule wording reused in twist.
- [ ] Trouble near 35% (20–45% window); idea near 64%; twist near 74%; "Now..." at `>= 80%`.
- [ ] Twist uses one of the 7 types; ending uses one of the 3 allowed patterns; no banned items.
- [ ] Last line `<= 12` words (aim 8), flips the rule; `0.4–0.6 s` hold possible.
- [ ] Total words within target budget; G1 estimate `<= 90.9 s` or documented exception.
- [ ] Every character has a fixed signature look distinct from background extras; no name overlays planned.
- [ ] `episode.json -> lines[]`, `audio/lines_txt/*.txt`, `cast` prefixes, and `scenes[].lines` are in sync.
- [ ] Every line has a showable action and a shot-card row.

Next: [animation-and-cinematography.md](animation-and-cinematography.md) for staging those beats · [voice-and-audio.md](voice-and-audio.md) for casting and pacing.
