# Script Blueprints — 10 Production-Ready Cards

Adapt any card into `episodes/<slug>/episode.json`. Structure/stats doctrine: [story-patterns-and-hooks.md](story-patterns-and-hooks.md). Every asset name below was checked against [catalog](../assets/catalog.json) — set/env/vfx/prop/acc/bed/sfx/mood/voice keys only; "missing prop" = needs a small custom build before production.

House defaults unless a card says otherwise: 60 s / ~264 words @ 4.4 w/s (write ~240, keep ≤400-word G1 ceiling), rule on line 1 or hook line 1 + rule line 2, lead intro line 4–5, twist ~74%, "Now…" new-normal ending, narrator voice preset `narrator`. Characters are identified **visually** (distinct archetype + hair + accessories + signature colour), never name overlays.

Original 5-beat source bank (Rule → World → Problem → Turn → Payoff, 200–280 w) summarized here as cards — prose lives only in the research bank, not in this repo file.

## Quick selection matrix

| # | Blueprint | Genre | Target | Twist | Complexity* |
|---:|---|---|---|---|---|
| 1 | The Whisper Tax | Creepy/Mystery | 75 s→trim 60 s (264 w) | Wording gap | 1 custom (memory wisp VFX) |
| 2 | The Shadow Union | Funny | 60 s (264 w) | Weakness is the tool | 2 custom (shadow double, picket sign text) |
| 3 | The Compliment Economy | Wholesome/Funny | 60 s (264 w) | Keeper is a victim | 1 custom (bakery goods/register) |
| 4 | The Backwards Birthday | Weird/Sci-Fi | 60 s (264 w) | Backwards on purpose | 2 custom (cake+candles, age counter) |
| 5 | The Library of Unwritten Books | Mystery/Creepy | 60–75 s (264–330 w) | Role reversal | 2 custom (books/shelves, glowing book) |
| 6 | The Rain of Regrets | Creepy/Poetic | 60 s (264 w) | Wording gap | 2 custom (rain VFX, timeline drops) |
| 7 | The Mayor's Left Shoe | Funny/Absurdist | 60 s (264 w) | The hand-over | 1 custom (giant shoe pair) |
| 8 | The Color Ration | Dystopian/Wholesome | 60 s (264 w) | Backwards on purpose | 0 custom (grade trick only) |
| 9 | The Elevator to Nowhere | Creepy/Liminal | 60–75 s (264–330 w) | Hidden kindness | 2 custom (elevator set, floor-13 button) |
| 10 | The Dream Delivery Service | Wholesome/Weird | 60 s (264 w) | Hidden kindness | 1 custom (package prop) |

\*Complexity = custom props/effects beyond catalog. **Only #8 is 100% existing-catalog today**; all others need 1–2 small builds (listed per card). Genre picks: Funny #2/#7, Creepy #1/#5/#6/#9, Wholesome #3/#10, Weird/Sci-Fi #4/#10, Dystopian #8.

---

## 1. The Whisper Tax — Creepy/Mystery

- **Runtime/words:** 60 s / ~240 w (source ~75 s; trim festival examples to two).
- **Rule premise (1 line):** Every whisper costs the speaker one loved memory; shouting costs nothing.
- **Frame-0 hook:** `kid` archetype mid-shout in a silent town square, a `vfx_smoke_puff` wisp leaking from a background woman's mouth as her face blanks.
- **Plant→Payoff:** Plant: librarian loses reading to a "shhh"; brother Toby's fever forces whispers (each breath = a memory; he forgets dog, then narrator). Town-wide loud festival bans whispering, but Toby whispers in sleep. **Payoff:** narrator screams memories *at* the fever/thief; Toby wakes laughing; rule restated inverted — a shout gives memories back.
- **Twist:** Wording gap (rule taxes whispers, not volume received).
- **Sets/props:** `set_town_street` + `env_bench`, `env_streetlamp`, `env_shopfront`; `mood: sunset`. `vfx_smoke_puff` as memory wisps.
- **Audio:** `bed_drone`, `sfx: gasp`, `sniff` (fever). Voice `narrator`; sick brother `hero` quieter.
- **Cast (distinct looks):** narrator `kid` (`acc_cap` red, yellow torso — series hero); Toby `baby`→ use `kid` scaled red-cap-less, `hair_swept`, blue; librarian `grandma` (`acc_glasses`, purple); Mayor `dad` (`acc_tie` + `acc_mustache`).
- **Missing:** Memory-orb/wisp VFX variant (reuse `vfx_smoke_puff` tinted); festival bunting dressing optional.

## 2. The Shadow Union — Funny/Whimsical

- **Runtime/words:** 60 s / ~264 w.
- **Rule premise:** Your shadow has a union contract — breaks, dental, and it will strike.
- **Frame-0 hook:** Shadow-double figure holding a tiny picket `prop_sign`, wearing `acc_glasses`, lounging while its owner poses at a science-fair volcano (`env_table`).
- **Plant→Payoff:** Plant: Mayor's shadow pickets City Hall; baker's shadow quit (crooked bread). Narrator's shadow Gerald takes hour lunches, strikes over a puddle → shadowless science fair. Eclipse erases all shadows 4 min; only Gerald thrives, spelling HI MOM across bleachers. **Payoff:** union elects him Shop Steward; he negotiates narrator's breaks; sunglasses gag.
- **Twist:** Weakness is the tool (lazy shadow is the star).
- **Sets/props:** `set_town_street` + `env_shopfront`, `env_bench`; `set_classroom` (science fair) + `env_table`; `mood: day`.
- **Audio:** `bed_ukulele`, `sfx: scratch`, `squeak`. Voice `narrator`; Gerald `hero` smug.
- **Cast:** narrator `guy` (`hair_spiky`); Gerald = dark `guy` clone, `acc_glasses` + `acc_cap` backwards look, no skin-tone colour (all-dark torso/pants); Mom `mom`; Mayor `dad` (`acc_tie`).
- **Missing:** Shadow-double character build (dark material clone — 1 fig); picket-sign text texture.

## 3. The Compliment Economy — Wholesome/Funny

- **Runtime/words:** 60 s / ~264 w.
- **Rule premise:** Everything is paid for with genuine compliments; fake ones bounce.
- **Frame-0 hook:** Grumpy baker (`dad`, flour-white torso) behind `env_shopfront` counter; narrator's compliment visibly bouncing `sfx: squeak`; empty cinnamon-roll tray (`env_table`).
- **Plant→Payoff:** Plant: café/mechanic/landlord all transact in compliments; pigeons paid in flattery. Narrator fails three times at Marcus's bakery (lease ends Friday). Health inspector bites, freezes, pays *three* genuine compliments, takes six rolls. **Payoff:** reveal — rolls taste like being believed in; queue wraps block; narrator pays with "You didn't quit."
- **Twist:** Keeper is a victim (the compliments *are* the baker's gift).
- **Sets/props:** `set_town_street` + `env_shopfront`, `env_table`, `env_chair`; `mood: day`.
- **Audio:** `bed_jingle`, `sfx: ching` (register ding = compliment accepted), `gasp`. Voice `narrator`; inspector `authority`.
- **Cast:** narrator `kid` (series hero); Marcus `dad` (`acc_mustache`, apron-white torso recolour, `hair_slick`); inspector `dad` variant (`acc_tie`, glasses `acc_glasses`, clipboard = `prop_sign` small); sister `girl` (`acc_skirt`).
- **Missing:** Cinnamon-roll prop + register mesh (counter + `ching` carries most of it).

## 4. The Backwards Birthday — Weird/Sci-Fi

- **Runtime/words:** 60 s / ~264 w (source 80 s; trim world examples).
- **Rule premise:** On your birthday you age backward one year per candle; cake is a time machine.
- **Frame-0 hook:** `grandpa` archetype suddenly `kid`-scaled at a birthday table blowing out candles; age-counter overlay ticking down.
- **Plant→Payoff:** Plant: toddlers re-babyproofed; retirement home = preschool; Grandpa (now 8) wins a Nerf war. Narrator turns 18 tomorrow = newborn, med-school letter unwritten; sister hides lighters with him. Blackout kills candle option; flashlight choir; sister: wish on *us*. **Payoff:** wakes 18 going *up*; Grandpa 79 again; letter arrives; rule restated with love-exception.
- **Twist:** Backwards on purpose (refusing the ritual breaks it).
- **Sets/props:** `set_living_room` + `env_table`, `env_sofa`, `env_tv_stand`; `set_town_street` (rooftop beat → `env_house_two_story`); `mood: indoor` → `night` (blackout).
- **Audio:** `bed_piano_soft`, `sfx: gasp`, `squeak`, `drop` (blackout). Voice `narrator`; sister `friend`; Grandpa `elder`.
- **Cast:** narrator `guy` (`hair_messy`); sister `girl` (`hair_ponytail`, `acc_skirt`); Grandpa `grandpa` (`acc_beard`, `acc_cane`) + `kid`-form double (same hair, yellow torso) for post-candle shots.
- **Missing:** Birthday cake + candles prop; counting-down age-counter overlay (use `hit_counter` generator).

## 5. The Library of Unwritten Books — Mystery/Creepy

- **Runtime/words:** 75 s / ~330 w (≤400 G1) or trim to 60 s/264 w.
- **Rule premise:** The library only holds books not yet written; you borrow your future.
- **Frame-0 hook:** Empty checkout desk (`env_desk_pc` dressed as desk, `env_table`); narrator pulls a warm, blank book whose due stamp reads *yesterday* (`prop_sign` stamp card).
- **Plant→Payoff:** Plant: librarian unborn; Mayor borrowed his resignation speech, never returned it. Narrator's book "The Day I Save Toby" is erased, not blank; Toby's fever spikes. 3 AM overdue notice in narrator's own handwriting. Restricted section: "The Day Toby Saves Me" — narrator is subject, not author. **Payoff:** last page read first cures Toby; book fills in Toby's crayon scrawl; librarian appears — Toby, 40 years older; late fee = one hug.
- **Twist:** Role reversal (saved ↔ savior; child librarian).
- **Sets/props:** `set_great_hall` (library shell) + `env_table`, `env_chair`; `set_living_room` (3 AM door); `mood: indoor`/`night`.
- **Audio:** `bed_organ` (turn) under `bed_drone`, `sfx: rip`, `scratch`, `gasp`. Voice `narrator`; elder Toby `elder`.
- **Cast:** narrator `guy`; young Toby `kid` (red `acc_cap`); elder Toby/librarian `grandma` variant (`acc_glasses`, `hair_bun`, swap torso teal); Mayor `dad` (`acc_tie`).
- **Missing:** Bookshelf + book props (2 builds; `prop_sign` cards as book covers interim); glowing-book VFX (tint `vfx_heal_ring`).

## 6. The Rain of Regrets — Creepy/Poetic

- **Runtime/words:** 60 s / ~264 w (source 75 s; trim forecast gags to three).
- **Rule premise:** It rains whatever you regret most; forecasts are emotional.
- **Frame-0 hook:** `env_cloud` overhead at `set_town_street`; narrator on `env_house_two_story` roof with tarp (`prop_sign` sheet) as letter-shaped rain (`vfx_smoke_puff` drops) falls.
- **Plant→Payoff:** Plant: custom umbrellas catch specific regrets; drains thick with unsent texts. Tomorrow: Category-5 "Night I Didn't Run" (froze while Toby was in danger). Storm hits — drops show *futures* where he did run (graduation, old Toby, laughing). **Payoff:** hurricane becomes gallery; drains glow gold; rain stops; tomorrow sunny; umbrella rots away; Toby dean's-list text.
- **Twist:** Wording gap ("rains regrets" — storm shows what wasn't lost).
- **Sets/props:** `set_town_street` + `env_tree_pine`, `env_bush`, `env_house_small`; `vfx_lightning`; `mood: sunset`→`night`.
- **Audio:** `bed_violin` → `bed_piano_soft` (lift), `sfx: drop`, `boom` (thunder crack-lite), `squeak` (tarp). Voice `narrator` (slow-burn); Toby `hero`.
- **Cast:** narrator `guy` (`hair_messy`, dark torso); Toby `kid` (red cap); neighbors `mom`/`dad` with `env_table` sandbag dressing.
- **Missing:** Rain VFX (particle sheet — biggest build in bank); timeline-drop inserts (picture cards = `prop_sign` faces).

## 7. The Mayor's Left Shoe — Funny/Absurdist

- **Runtime/words:** 60 s / ~264 w.
- **Rule premise:** The Mayor's left shoe walks you to yesterday, right shoe to tomorrow.
- **Frame-0 hook:** Giant left shoe on `prop_statue` plinth in `set_great_hall`; treadmill gag (`env_desk_pc` console dressing); shoe dragging narrator by the ankle.
- **Plant→Payoff:** Plant: town hall paces the left shoe for census loops; right shoe banned from library (spoils endings); Mom bribes it for lottery peeks. Mayor quits; shoes lost to case/ocean; narrator (size 9 wide, only fit) inherits. Sinkhole swallows clock tower; left shoe drags him through 1987/1952/1901 for blueprints (kiss Grandma, steal donut); right shoe washes up. **Payoff:** narrator fitted as Mayor; left shoe → fixes; right shoe → donut shop Tuesdays.
- **Twist:** The hand-over.
- **Sets/props:** `set_great_hall` + `prop_statue`, `prop_sign`; `set_town_street` (sinkhole = dark `env_rock_cluster` pit dressing); `mood: day`.
- **Audio:** `bed_jingle`, `sfx: squeak`, `drop`, `oof_rev` (drag). Voice `narrator`; Mayor `authority`.
- **Cast:** narrator/Young Mayor `guy` → `dad` crown-less (`acc_tie` added at handover); Mayor `dad` (`acc_mustache`, `acc_crown` for ceremony gag — swap); Grandma `grandma` (`acc_glasses`).
- **Missing:** Giant shoe pair (1 build, two colourways); glass case (transparent box — reuse `env_table` glass dressing if available).

## 8. The Color Ration — Dystopian/Wholesome ★ 100% catalog

- **Runtime/words:** 60 s / ~264 w (source 80 s; trim district gags).
- **Rule premise:** Colours are rationed — the poor see gray; the rich see rainbows.
- **Frame-0 hook:** Fully desaturated `set_town_street` (gray grade), one `env_flower_patch` in faint orange (sister's traded swatch) glowing in `mood: sunset`.
- **Plant→Payoff:** Plant: Color Bank on Main St; blue = middle-class, red = luxury; sister stares at sunset-orange swatch. Narrator saved 3 months of gray for 1 minute of "forest" for Toby's birthday (never seen real green). Bank glitches: 47 s free colour — district weeps at stop signs, hugs hydrant (`env_streetlamp`). **Payoff:** Toby remembers green, draws it with gray crayons (cross-hatching); kids copy; Bank cuts prices; "forest" is the new gray.
- **Twist:** Backwards on purpose (imagination spends what money can't).
- **Sets/props:** `set_town_street` + `env_shopfront`, `env_bench`, `env_flower_patch`, `env_tree_oak`; `set_living_room` (gray home); `mood: sunset`/`day`. Saturation toggle = grade pass on `set_town_street` + `env_table` crayon beat.
- **Audio:** `bed_numbers` (bank) → `bed_piano_soft` (lift), `sfx: ching`, `dial` (glitch), `gasp`. Voice `narrator`; Toby `hero`; clerk `authority`.
- **Cast:** narrator `guy` (gray torso); Toby `kid` (red cap pops after glitch — signature colour payoff); sister `girl` (`hair_bob`); clerk `mom` (`acc_glasses`, stern).
- **Missing:** None. Gray↔colour is a grade toggle, not a prop.

## 9. The Elevator to Nowhere — Creepy/Liminal

- **Runtime/words:** 75 s / ~330 w (≤400 G1) or trim to 60 s/264 w.
- **Rule premise:** Every elevator goes to a floor not on the buttons — floor 13 in a 12-floor building.
- **Frame-0 hook:** Brass 13 button glowing on `prop_sign` panel in a gray lobby (`set_great_hall` shell, `mood: indoor`); one small shoe (Toby's) left on `env_table`.
- **Plant→Payoff:** Plant: floor-13 air smells of ozone/pennies; returnees come back wrong (1923 song); welded button regrows. Toby presses it, steps out laughing, doors close; manager claims he never existed — narrator holds the shoe. 3 AM fire alarm: every elevator opens on 13 at once; changed people pour out. **Payoff:** Toby returns with glowing flower; visits Tuesdays by stairs; elevator waits; he "built" floor 13, sends postcards.
- **Twist:** Hidden kindness (floor 13 is care, not theft — reveal reframes dread).
- **Sets/props:** `set_great_hall` (lobby) + `prop_sign`, `env_bench`; `set_infirmary` dressing optional for manager office; `mood: night`.
- **Audio:** `bed_organ`, `sfx: dial`, `boom` (alarm doors), `gasp`, `siren` (3 AM alarm). Voice `narrator`; manager `authority`; Toby `hero` (uncanny calm).
- **Cast:** narrator `guy`; Toby `kid` (red cap — series-recognition anchor); manager `dad` (`acc_tie`, `acc_glasses`); Mrs. Vance `grandma` (humming gag, `shake_head`).
- **Missing:** Elevator cab set + brass-button panel (2 builds; hallway-of-doors = `set_great_hall` door dressing interim); glowing flower (`vfx_heal_ring` tinted small).

## 10. The Dream Delivery Service — Wholesome/Weird

- **Runtime/words:** 60 s / ~264 w.
- **Rule premise:** Dreams arrive as next-morning packages; nightmares need a signature.
- **Frame-0 hook:** Mail carrier Dave at `env_mailbox` handing narrator a flat, feather-light empty box; `env_house_small` stoop, dawn `mood: sunset`.
- **Plant→Payoff:** Plant: REM Express trucks; mom's Paris flight smells of croissants; Henderson screams at teeth-box. Narrator dreamless 3 years (since accident/Toby — cut personal detail carefully for tone); town pities "the Dreamless Kid." Oversized package, no postage, Toby's handwriting. **Payoff:** Toby sent his own dreams for 3 years ("you needed them more"); Dave now delivers shared versions daily; COD gag (Call On Dave).
- **Twist:** Hidden kindness.
- **Sets/props:** `set_town_street` + `env_mailbox`, `env_house_small`, `env_house_two_story`, `env_car` (REM truck); `set_living_room` (morning boxes); `mood: sunset`→`day`.
- **Audio:** `bed_piano_soft`, `sfx: drop` (package thud), `squeak`, `rip` (tape). Voice `narrator`; Dave `friend`; Toby `hero` (voice-message beat).
- **Cast:** narrator `kid`→`guy` (series hero — pick one and keep for all episodes); Dave `guy` variant (`acc_cap` teal, `acc_backpack` mail satchel); mom `mom`; Mr. Henderson `grandpa` (`acc_glasses`).
- **Missing:** Package/box prop with glow seam (1 build; `env_table` boxes interim); REM truck livery (sign texture on `env_car`).

---

## Adaptation checklist (every card)

1. Rewrite premise as one countable sentence (spell numbers as words); rule line 1 or hook+rule by line 2.
2. Pick voice presets per role from catalog `voice_presets` (`narrator/hero/friend/authority/elder`); keep hero visually identical across episodes (Rule: distinct looks, no name overlays).
3. Budget words = seconds × 4.4 − 10%; run `scripts/beat_check.py` (G1 ≤400 w / ≤90.9 s) before voicing.
4. Plant the twist detail in the first third, verbatim; payoff it on the interface object (§5 of patterns file).
5. Build only the listed missing props; everything else must resolve to catalog names above.
