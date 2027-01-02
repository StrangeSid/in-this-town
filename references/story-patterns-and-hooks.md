# Story Patterns and Hooks

Why In This Town stories land, measured. Companion files: [script-blueprints.md](script-blueprints.md), [voice-and-music-recipes.md](voice-and-music-recipes.md), [open-source-ecosystem.md](open-source-ecosystem.md). Asset names from [catalog](../assets/catalog.json).

Labels: `[measured]` = instrumented on live site/films, `[documented]` = site/repo/public skill text, `[inferred]` = reasoned mapping. No script prose reproduced here — structure/stats only.

## 1. The 12 library scripts on inthistown.io — measured shape `[measured]`

Source: public library page fetched 2026-12-22. Whole-page stats: 103–167 words (median 147.5), 14–18 lines (median 16), median 9 words/line, lead's "I'm/I am" line always line 4–5.

| # | Key | Lines | UI words | Rule line | Lead intro (#) | Dialogue lines | Ending shape (paraphrased) |
|---:|---|---:|---:|---:|---:|---:|---|
| 1 | `huss` — everybody parties except me | 14 | 103 | 1 | 4 | 1 | Rule-word chant repeated as button |
| 2 | `creepy-train` — miss the 11:59 train | 17 | 165 | 2 | 5 | 0 | Mirror-double reveal: the other one wears narrator's jacket |
| 3 | `funny` — every lie makes you sink | 14 | 119 | 2 | 4 | 2 | Physical gag completes: he goes all the way down |
| 4 | `school-late` — one minute late, they forget you | 17 | 167 | 2 | 4 | 1 | Inversion: institution forgets to exist |
| 5 | `timers-older` — "you'll understand when you're older" | 16 | 141 | 2 | 4 | 4 | Visible age transformation at the table |
| 6 | `money-brag` — brag once, it turns to gold | 15 | 147 | 2 | 5 | 3 | Social payoff: first standing applause |
| 7 | `huss-aura` — everybody sleeps till noon except me | 18 | 157 | 1 | 4 | 1 | Rule-word chant repeated as button |
| 8 | `creepy-house` — three rules on the cellar door | 16 | 161 | 2 | 4 | 1 | Reader becomes the rule's subject |
| 9 | `school-bus` — never sleep on the last bus | 16 | 164 | 2 | 4 | 0 | Gentle misdirect: monster needs homework help |
| 10 | `chaos-sneeze` — sneeze on it, it freezes | 17 | 134 | 2 | 4 | 0 | Threat aimed at camera/narrator |
| 11 | `timers-words` — today's word count on your chest | 17 | 148 | 2 | 5 | 1 | Small rule-bend: one extra word, just for me |
| 12 | `money-no` — nobody can say no | 16 | 133 | 2 | 5 | 8 | Absurd ownership payoff (store + pony) |

### Key takeaways `[measured]`

- **10/12 are hook-first, 2/12 rule-first.** Ten open on a striking situation line, put "In this town…" on line 2, introduce the lead on line 4–5. Only the two "everybody…except me" (`huss-*`) scripts open on the rule itself (line 1). The hook line is a *scene*, not a thesis.
- Lead intro is metronomic: line 4 or 5, "I am X, and I am the odd one out because…" pattern. Dialogue is sparse (median 1 quoted line; range 0–8) — narrator reads everything; quotes exist for the punchline, not conversation.
- Endings are never morals. They are one of: visual completion, inversion, mirror reveal, or absurd ownership — all showable in one shot, most on a close-up.
- The library scripts (~150 words ≈ 34 s at 264 wpm) are *shorter* than the generator's 30 s/60 s targets. Library = trimmed exemplars; generator = fuller drafts. Trim toward library density when targeting ≤30 s.

## 2. Seven live generator experiments `[measured]`

Same rule, three styles; then keyword, multi-sentence, and number probes. Latency 11.1–31 s (median 18.9 s); UI copy: "Most take 20 to 40 seconds."

| Test | Input shape | Style/length | Words/lines | Elapsed | Finding |
|---|---|---|---:|---:|---|
| exp1 | Lie → shoes turn to ice | Funny / 60 s | 284 / 35 | 31 s | Comic staging: authority confession twist |
| exp2 | Same rule | Creepy / 60 s | 264 / 25 | 22.3 s | Same semantics, eerie mirror/reflection ending |
| exp3 | Same rule | Sweet / 30 s | 132 / 14 | 15.5 s | Warm cast/set swap; friend shares blame |
| exp4 | Keyword-stuffed place+weather+rule | Creepy / 60 s | 263 / 26 | 11.1 s | Keywords preserved verbatim into script (woods, night, rain, shadow, whisper); place may drop to line 2 |
| exp5 | "sink" (4 chars) | Auto / 30 s | — | 2.2 s | Client reject: rule needs ≥8 chars; no quota spent |
| exp6 | Three-sentence mini-story (Mia/pencil/door/follower) | Auto / 30 s | 143 / 13 | 11.2 s | **Multi-sentence collapse:** rewritten to one "In this town…" rule + story; named leads/objects (Mia, pencil, door, follower) survive |
| exp7 | Rule with digits `3`, `100` | Funny / 60 s | 245 / 24 | 26.6 s | **Digit normalization:** `3`→"three", `100`→"one hundred"; numbers spawn countable props (bucket, mayor, clock tower) |

Rules to copy `[inferred]`:

1. **Style changes staging, not premise.** Funny/Creepy/Sweet held the rule identical and re-cast/re-lit it. Write the rule once; restyle via set, cast (`archetypes` in catalog), `mood`, and bed choice — see blueprints.
2. **Length is honored by word budget, roughly:** 30 s → 132–143 words; 60 s → 245–284 words (target 264). Aim mid-range; linter `G1` (§6) hard-caps at 400 words.
3. **Normalize before writing:** spell out every digit ("three", "one hundred", "eleven fifty-nine"), collapse multi-sentence premises to one rule sentence, keep exactly one named lead + one key object. Generators — and TTS/captions — handle words, not numerals `[measured]`.
4. **Keyword preservation is literal.** Any place/weather/object word in the rule will reappear; choose rule wording for the shots you want (see §4 taxonomy).

## 3. Winning hook formulas `[measured]` `[documented]`

Frame 0 must carry a big readable subject (character face ≥ MCU, creature, or rule-as-interface object) — measured hits put it at frame 0 or within ~2 s; first hard cut typically 0.5–3.6 s. Line 1 does one of:

| Formula | Line-1 job | Example pattern (paraphrased) | Best for |
|---|---|---|---|
| **A. Situation-first hook** (library default, 10/12) | Show the rule already biting someone, rule named on line 2 | "The clock says 11:59 and the train won't wait" → rule line next | Creepy, Funny |
| **B. Rule-first** (huss pattern, 2/12) | State the countable rule + price in line 1 | "In this town, every X costs N" | Money/counter rules, series pilots |
| **C. Odd-one-out** | Everyone does X except the narrator (lead intro still line 4–5) | "Everybody sleeps till noon except me" | Huss-style chant endings, envy comedy |
| **D. Tear-price** (our original test script) | Price tag first, payer second | "In this town, one tear costs ten thousand gold coins" — rule line 1, price painted on clock tower line 2 `[measured: our own script bank]` | Dystopian/wholesome |

House default: **A for standalone episodes, B when the rule-object (§4) needs its price read on screen in shot 1.** Either way the rule is fully stated by ~3 s at 264 wpm (~13 words) `[documented: viewgum skill]`.

Producer-formulated opener/ender pair `[documented]` (creator's own prompt, @inthisvillagestories tutorial reel, 2027-01-02): **"Start in the middle of the action. Never use the same shot size twice in a row. End on a question."** — maps to formula A (mid-action), gate #6 and is **stricter** than "never repeat angle >2 beats"; "end on a question" maps to the in-story comment-bait ending menu ([../docs/story-format.md](../docs/story-format.md#ending-menu)). Its "two things to pick" tip = explicit **A/B choice** in the comment prompt — not one of our three ending types; treat as optional comment-bait variant only, and never pair it with a follow ask (repo CTA rule). Also: "Send me frames before you render the whole thing" = G3 stills gate, independent confirmation.

Eleven-beat skeleton behind both `[documented: town-story-skill beats.md]`: rule (0–3%) → how it works (3–8%) → life under rule (8–16%) → "me" (9–20%) → plants (15–33%) → trouble ~35% → gets worse (35–62%) → idea ~64% → turn/twist ~74% → payoff (80–93%) → new normal (93–100%, "Now…" line, last line ~8 words restating rule with one change).

## 4. Seven proven twist archetypes `[documented]`

From the public story skill's measured set (15 closely-read shorts); most common first in practice. Every twist must spend a plant from the first third — nothing new may appear at the turn.

| # | Archetype | Mechanism | Plant it with |
|---:|---|---|---|
| 1 | Hidden kindness | Someone quietly bore the rule's cost for the hero all along | One repeated small sacrifice in beat 5 |
| 2 | Wording gap / loophole | Rule counts X; hero does Y — the exact wording leaves the gap | Rule's precise verb/noun, repeated verbatim |
| 3 | Role reversal | Keeper ↔ victim, child ↔ elder, monster ↔ helper swap | Authority figure shown trapped once, early |
| 4 | Weakness is the tool | The odd-one-out trait is the only thing that works | Hero's "problem" trait stated as a flaw at intro |
| 5 | Backwards on purpose | Hero does the feared/forbidden act because now it helps | Forbidden act named + avoided twice before |
| 6 | Keeper is a victim | Enforcer is trapped by their own rule | Enforcer paying the price in a background gag |
| 7 | The cheat shown up | Apparent winner was bending the rule; plain act beats him | Cheater's shortcut shown, unpunished, mid-story |
| 8* | The hand-over | Hero ends up holding the town-running thing, runs it kindly | Object introduced as civic furniture, not treasure |

*Narrative sets list seven kinds by pairing keeper/hand-over; treat hand-over as the wholesome variant of role reversal. Never: dream, stranger-with-answer, unmentioned power, spoken moral `[documented]`.

## 5. Diegetic rule-as-interface taxonomy `[measured]` `[inferred]`

Hits make the rule a visible, countable object in most shots (one brandbook measurement: ~70% of hits show the rule as an interface `[documented: third-party]`). Build one interface prop per episode; it carries exposition so narration can stay fast.

| Type | Interface object | Shows | Catalog build today | Custom prop needed? |
|---|---|---|---|---|
| Counter / HUD | Floating number above head, chest display | Countdowns, word counts, ages | Overlay generators (`hit_counter`, `charge_bar`) + `prop_sign` | Timer numerals as overlay text |
| Meter / gauge | Fill level, price board | Money, tears, compliment balance | `prop_sign` + `env_shopfront` board | Fill-bar mesh |
| Painted sign in world | Clock-tower price, shop board, closing-time sign | Rule + price in shot 1 | `prop_sign`, `env_shopfront`, `set_town_street` | Text texture per episode |
| Jar / vessel | Jar that fills, basket, bucket | Countable costs (tears, whispers, coins) | `env_table` + jar mesh | Jar + fill liquid mesh |
| Clock / calendar | Tower clock, due-date stamp, calendar page | Time rules, deadlines | `prop_sign` face + `set_classroom` clock dressing | Clock face texture |
| Backpack / wagon load | Things carried grow/shrink | Burden rules (regrets, shadows' tools) | `acc_backpack`, `env_car` | Load meshes |
| Price board / register | Till that dings, menu board | Economy rules (buys, brags, compliments) | `env_shopfront`, `env_table`, `sfx: ching` | Register + goods prop |
| Transformation on body | Sinking into floor, freezing, gold skin, aging | Body rules | Poses/`vfx_smoke_puff`, `vfx_heal_ring` (inverse) | Effect mesh per rule |

Design rule: the interface must change state on screen at least three times (plant → trouble → turn) so the twist is *shown* on the object, not narrated.

## 6. Runtime-to-word budget `[measured]`

Master clock: **264 wpm = 4.4 words/s** (8 sample films 252–267 wpm; our `scripts/beat_check.py` uses the same 4.4 w/s) `[measured]`. One sentence ≈ one shot; median library line 9 words ≈ 2 s.

| Target | Words @4.4 w/s | Lines @~9 w | Gate | Notes |
|---:|---:|---:|---|---|
| 18 s | ~79 | 8–10 | — | Highlight/reel cut; library scripts already exceed this — trim hard |
| 30 s | ~132 | 13–15 | — | Generator-proven (132–143 w); sweet spot for one gag + twist |
| 45 s | ~198 | 20–23 | — | Minimum for full 11-beat arc with 3 examples |
| 60 s | ~264 | 24–35 | — | Generator-proven (245–284 w); house default |
| 90 s | ~396 | 36–45 | **G1 ceiling: 400 words / 90.9 s FAIL above** `[documented: beat_check.py]` | Max single-episode length in our pipeline |
| 120 s | ~528 | 55+ | **Exceeds G1** | Classic long-form (viewgum ~610 w / 142 s median long) — split into two episodes or raise gate deliberately; do not silently overflow |

Budget mantra: seconds × 4.4, minus ~10% headroom for pause tags and punchline holds (game: write 240 words for a "60 s" episode).

## 7. Linter divergence — three checkers, three doctrines `[measured]` `[documented]`

| Checker | Rule position | Word target | Length model | Ending demand |
|---|---|---|---|---|
| `viewgum` `check.mjs` (CC-BY skill) | **FAIL unless rule is line 1** ("rule first") | ~280 w / 60 s; ~610 w long | 11 beats, trouble ~35%, idea ~64%, twist ~74% | "Now…" line + ~8-word rule restatement (WARN) |
| inthistown.io library (10/12 scripts) | Hook line 1, rule line 2 — **fails `check.mjs` "rule first"** `[measured]` | 103–167 w | 5-part hook/rule/kid/crisis/twist marketing shape | Visual punchline, chant, or inversion |
| **Ours: `scripts/beat_check.py`** | WARN if rule (contains "in this town") first appears after line 2; FAIL only if absent | 264 wpm; **G1 FAIL >400 w or >90.9 s** | Median line ≤9 w (WARN >9, max >16); last line ≤12 w (WARN); quoted >6 or >25% (WARN); "Now" preferred (WARN) | Last-line brevity; no hard "Now" FAIL |

Resolution `[inferred]`: our checker sits between the two — it *allows* the proven hook-first opening (rule by line 2) while enforcing the load-bearing constraints both agree on (word budget, short lines, no CTA/"part two" language, banned phrases). When adapting a blueprint: put rule on line 1 **or** a filmable hook on line 1 + rule on line 2; never later. Run `beat_check.py` before voicing; fix FAILs, justify WARNs.
