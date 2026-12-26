# Animation & Cinematography

The visual language is fast, legible, stylised R6 animation: face-first reactions, snappy pose-to-pose action, always-moving cameras, and dense but safe-zone-clean staging. Everything here is available in the standard asset packs ([asset-standard.md](asset-standard.md)) and driven by `episode.json -> blender` ([architecture.md](architecture.md#blender-block)).

## Performance philosophy

- **Face before body.** Change the face expression on the anchor word; let the body hold or snap underneath it. Drawn anime faces carry emotion faster than limb motion.
- **Pose-to-pose, spring snaps.** Use 2-key `pose` → `pose_end` transitions for snappy reactions and one-shot clips (`shock_jump`, `punch`, `bow`) for punctuation. Loops (`idle_breathe`, `talk`, `walk`) keep scenes alive between beats.
- **Hold the read.** Let the payoff/twist land for `0.4–0.6 s` before cutting; don't move the camera away from the joke.
- **Auto face performance.** Multi-frame renders add natural blinking and talk-cycle mouth flaps automatically. Face swaps are texture swaps, not morph-target rigs.
- **No morph rig / no IK gymnastics.** The 7-bone R6 rig (`Root, Torso, Head, Arm.L, Arm.R, Leg.L, Leg.R`) is intentionally simple and repeatable. Work within clips, presets, and camera/lighting polish.
- **One shot, one idea.** Each shot proves one line: who, where, what changes. Cut on the word.

## How a shot is built (`tools/blender/render_blender.py`)

1. Start clean scene; append `set` collection from `sets.blend` (default `set_town_street`).
2. Apply `mood` lighting/world (`day`, `sunset`, `night`, `indoor`), AgX Medium High Contrast view (Filmic fallback), bloom via CPU compositor Glare (Threshold 2.5, Strength 0.35).
3. Place `props` (`env_*` from `world.blend`, others from `vfx.blend`) at `pos`/`yaw`/`scale`/`color`.
4. For each character in `shot.characters`: resolve `blender.characters[id]` spec + per-shot overrides, append `BouxR6` (`BouxR6_Crowd` for `tier="crowd"`) collection, apply uniform `scale`, `head_scale`, colors (sRGB → linear via IEC 61966-2-1), hair, accessories (bone anchors), optional `outfit` print, `short_sleeve`, `brow_color`, lapel hide; build layered face v2 timelines (`resolve_preset`, `build_face_timeline_v2`) backed by `face_compositor.get_or_build_face_path`.
5. Animate: valid `anim` clip (with `anim_speed`) **or** static `pose` → `pose_end` keyframes; optional `pos` → `pos_end` and `yaw` → `yaw_end`.
6. Build face timeline (`frame_change_pre` handler) for talking and/or auto-blink on multi-frame renders.
7. Place `vfx` assets from `vfx.blend`.
8. Camera: `cam_start` default `{pos:[0,-10,4.0], look:[0,0,3.4], lens:45, fstop:2.4}`; `cam_end` keyframes if present (ignores `cam_move`); otherwise `cam_move` preset if given.
9. Render JPEG quality 92: `stills/<shot_id>.jpg` at midpoint for `--stills-only`, or `frames/%06d.jpg` for the full range.

Frame range: if `plan.json` exists and `shot.id` matches a plan scene id → `floor(g0*fps)..ceil(g1*fps)`; otherwise `duration` (default 2.0 s) sequential from cursor.

## Animations (`tools/blender/animations.py`)

### Loop clips (13)

| Clip | Period @1.0x | Use |
|---|---:|---|
| `idle_breathe` | 48 | Default standing life |
| `walk` | 24 | Normal locomotion |
| `run` | 16 | Urgent/action locomotion |
| `sneak` | 36 | Sneaking, sneaky schemes |
| `sit_idle` | 48 | Seated scenes |
| `talk` | 30 | Default narrator/character talking loop |
| `talk_excited` | 20 | Fast, energized speech |
| `argue` | 18 | Confrontation/accusation |
| `wave` | 18 | Greeting, friendly beat |
| `laugh` | 14 | Joke/payoff reaction |
| `cry` | 22 | Sadness/tears |
| `nod` | 20 | Agreement, confirmation |
| `shake_head` | 20 | Refusal, disbelief |

`anim_speed` multiplies playback rate (e.g. `1.2` = 20% faster). Loop clips stay in phase across the shot automatically.

### One-shot clips (7)

`jump_joy` (celebration hop), `shock_jump` (startled jump), `punch` (attack), `knockback` (hit reaction), `point_dramatic` (accusation/reveal), `power_up` (charge/escalation), `bow` (formal apology/respect).

One-shots play once from shot start; pair them with a `face` and `cam_move`/`cam_end` accent.

### Precedence & talking

- Valid `anim` overrides `pose` / `pose_end` entirely.
- `pose_end` applies only when no valid `anim` is set (on the final frame).
- `talking` defaults **true** for `talk`, `talk_excited`, and `argue`; set explicitly for other clips/poses when the character speaks.
- `auto_blink` defaults **true** on full renders and **false** under `--stills-only`.

### Auto face timeline

- Natural blink: 3-frame blink every `78 + (seed % 23)` frames (seed from character index).
- Talking: frame offset `(rel // 3) % 5` cycles `talk_a` / `talk_b` / base `face` expression.
- `face` sets the resting expression: `neutral`, `determined`, `smile`, `smirk`, `grin`, `angry`, `shout`, `shocked`, `worried`, `sad`, `cry`, `wince` (`blink`, `talk_a`, `talk_b` are auto-driven).

## Static poses (`POSE_PRESETS`, 13)

| Pose | Read |
|---|---|
| `relaxed` | Arms lightly down, neutral stance |
| `idle` | Default standing pose |
| `hero_stand` | Chest out, arm set for hero/confident beat |
| `walk_a`, `walk_b` | Key poses / endpoints for a two-pose walk snap |
| `run_a`, `run_b` | Key poses / endpoints for a two-pose run snap |
| `punch` | Extended punch pose |
| `recoil` | Knockback/flinch pose |
| `kneel` | Kneeling/low beat |
| `point` | Pointing/accusing arm |
| `shock` | Startled arms-up silhouette |
| `crossed` | Arms crossed, skeptical/authority |

Use `pose` → `pose_end` pairs (`walk_a`→`walk_b`, `run_a`→`run_b`, `relaxed`→`point`) for full-shot motion without a loop clip.

## Camera presets & lens / DoF guidance

### 8 camera presets (`cam_move`)

| Preset | Motion | Best for |
|---|---|---|
| `static` | Locked camera (use sparingly) | Deliberate pause, insert, punchline hold |
| `push_in` | Smooth push toward subject | Realizations, rule statements, tension |
| `pull_out` | Reveal wider context | Scale gags, "everyone is watching" beats |
| `pan_left` | Lateral swing left | Following action/attention shift |
| `pan_right` | Lateral swing right | Following action/attention shift |
| `orbit_subtle` | Small arc around subject | Hero/object showcase, rule proof |
| `impact_shake` | Short shake | Hits, booms, shocks, title slams |
| `handheld` | Organic float | Uneasy/comic energy, walking beats |

Custom moves use `cam_start` + `cam_end` (`pos`, `look`, `lens`, `fstop`); a valid `cam_end` supersedes `cam_move`.

### Framing, lens, DoF

| Register | Lens (mm) | F-stop | Framing notes |
|---|---|---|---|
| Wide / establishing | 24–35 | 4.0–5.6 | Town geography, crowds, giant concept; keep hero readable (frame 0 hero/prop rule). |
| Medium / two-shot | 40–50 | 2.8–4.0 | Dialogue, plans/payoffs, 2+ character beats. |
| Close-up reaction | 55–75 | 2.2–2.8 | Face fills frame on anchor word; shallow DoF separates from background. |
| Extreme close-up | 75–100 | 2.2–2.4 | Single-eye/object beat for twist; use briefly (`<= 1 s`). |

- Camera default `lens 45`, `fstop 2.4` (shallow DoF on).
- Always frame at least one clean, unobstructed hero face/chest; center subjects within roughly `x = 35%..65%` when composing.
- Reference framing mix (measured): 41.4% wide/WS, 32.3% MCU, 13.5% CU, 1.5% ECU, 10.5% MS; close coverage 47.4%; 36.1% of shots have 2+ characters; 67.7% visibly moving cameras. Keep camera work **always moving** unless holding a joke.

## Shot grammar & cut rhythm

- **One line ≈ one shot.** Reference cuts are word-locked: median `0.020–0.058 s` from word onset (75–100% within 0.1 s). With `plan.json`, scene `g0` is the speech start, so shot cuts land on voice by construction.
- **Target shot length:** median around `1.0–2.5 s` for fast cuts (reference site: 48.1 shots/min; median 0.96–1.42 s; longest 2.71 s; laSenu target 1.35–2.6 s). If a line runs longer than ~3 s, cut mid-line with a second shot/framing (`cams` in Studio; split scenes or append shots in Blender).
- **Shot variety rule (hard gate #6):** never reuse the same camera angle/location for more than 2 consecutive beats. Rotate wide → medium → OTS → close-up reaction, with push-ins/pans on beats.
- **Continuity with safe zone:** faces, signs, and key props sit inside `x = 120..888`, `y = 288..1248`; captions occupy lower-third around `y = 1140` (~59.4% H) and must not cover faces or signs. In-world signs: 100% inside safe zone, unobstructed, readable in 0.5 s.
- **Shot card first:** fill [`templates/shot_card.md`](../templates/shot_card.md) for each shot (set, cast, faces, poses/anim, camera, props, SFX, safe-zone check) before editing `blender.shots[]`.

## Lighting & moods (4)

| Mood | Look | Use |
|---|---|---|
| `day` | Bright high-contrast sun, crisp shadows | Normal life, rule explanation, town geography |
| `sunset` | Warm low-angle golden light | Payoff/emotional warmth, turning point |
| `night` | Low ambient, practicals/moon key, cooler contrast | Twists, secrets, dramatic confrontation |
| `indoor` | Soft area key + fill, no wall hotspots | Rooms, halls, interiors |

- Dark characters/outfits **always** need rim lighting and a lighter or DoF-blurred background (`fstop 2.2–4.0`) so the silhouette separates.
- Grade is fixed AgX Medium High Contrast (Filmic fallback) with CPU compositor bloom. Keep color consistent scene-to-scene; avoid abrupt muddy→neon shifts.
- Avoid flat untextured primary colors; use beveled rigs/meshes and the standard palette.

## 7-point pre-render anti-pattern gate

Run before approving `--stills-only` previews and again on the final render:

1. **Clean sightlines** — zero foreground arms, poles, furniture, or props crossing between camera and hero face/chest.
2. **Grounded contact** — every character's feet and prop base sit on `Z = 0` with zero floor/clipping intersections.
3. **Silhouette separation** — rim light on dark characters/outfits; lighter or DoF-blurred background (`fstop 2.2–4.0`).
4. **In-world sign clearance** — any readable sign is 100% inside the safe zone, unobstructed by props or captions, large enough to read in 0.5 s.
5. **Caption safe-zone** — lower-third captions above UI chrome, below chests/signs, active-word highlight, 2–4 words max per beat.
6. **Shot variety** — never reuse the same camera angle/location for more than 2 consecutive beats; alternate wide/medium/OTS/close-up with push-ins.
7. **Consistent stylised assets** — use `rigs.blend` archetypes, `world.blend` sets/props, and overlay generators; never raw un-beveled cubes or flat primary-color boxes.

## Anti-patterns from the legacy renders (do not repeat)

| Failure seen in old Ep1/Ep2 | Prevention |
|---|---|
| Foreground limb sweeping across lens; camera jammed against props; characters sinking through tables | Compose with `cam_start`/`cam_end` and `pos` in open floor area; check every shot in `--stills-only`. |
| Floating detached arms, blocky un-beveled heads, flat slab hair, neon primary colors, stiff A-pose | Use `BouxR6` archetypes, hair library, color palette, and clips/poses; no raw cubes. |
| Pitch-black character with no rim light merging into dark background | Use `mood` lighting + lighter background + `fstop 2.2–4.0` separation. |
| Cropped/obstructed signs; weak payoff props | Place signs inside safe zone; make the rule object readable in 0.5 s at frame 0. |
| Captions over chests, hands, and signs; no highlight; orphaned wraps | Keep captions at `y = 1140`, max width 820; use `stress_words`; move signs above/below caption band. |
| Muddy grey → blown-out neon lighting jumps; empty flat-ground voids; scale mismatches | Use `set_*` + `world.blend` props, consistent mood/grade, and normalized asset scale. |
| Same parked camera for 7+ shots; zero motion-graphics punctuation | Enforce shot variety rule; use camera presets; layer overlays ([`tools/overlays.py`](../tools/overlays.py)) where appropriate. |

## 2D motion-graphics overlays

`tools/overlays.py` provides 8 primitives: `charge_bar`, `hit_counter`, `price_badge`, `ranking_card`, `chapter_tag`, `speedlines_radial`, `speedlines_horiz`, `impact_flash`. Previews live in `assets/blender/overlays_preview/` (8 PNGs at `1080×1920`). They are wired into `assemble.py` via `episode.json -> overlays[]` plus `<work>/choreo_events/*.json` cues (merged, composited before captions, 9:16 and 16:9 aware). Overlapping HUD cues warn unless both set `"vs_pair": true`.

## Choreography macros & grounding (v2)

- `blender.shots[].choreography[]` (alias `choreo[]`) accepts 6 macros from `catalog.choreography_macros`: `power_charge`, `beam_cast`, `heal_pulse`, `impact_double_flash`, `price_reveal`, `counter_step`. Each needs `type` + integer `at_frame >= 0`; rig macros require `actor`.
- `sit_idle` uses `Leg.L/R -90°` with `seat_top_z = 1.25u` → `root_z = -0.26u` (flush on seats; thigh top clears `2.35u` table underside). `shake_head` twists spine/head yaw on local **Y**, never **Z**.
- Choreography face overrides (`ko`, `power`, `closed_happy`) merge before final face timeline build; `build_face_timeline_v2` preserves the base brow state through blinks and talking. See [`VISUAL_STYLE_GUIDE.md`](VISUAL_STYLE_GUIDE.md).

## Staging checklist

- [ ] Every shot in `blender.shots[]` has an `id` matching its plan scene id (or intentional fallback `duration`).
- [ ] Frame 0 is hero/rule-object readable, not an empty establishing shot.
- [ ] `set` and `mood` support the beat; dark outfits have rim/background separation.
- [ ] `face` matches the line emotion; `talking`/`anim` chosen; `auto_blink` on for full renders.
- [ ] Camera moves (`cam_move` or `cam_start`+`cam_end`), lens/fstop vary by register.
- [ ] Character signature look consistent with `blender.characters[id]`; background extras use `tier="crowd"` (`BouxR6_Crowd`) and stay visually quieter than leads (Rule #284).
- [ ] `sit_idle` characters sit flush on `1.25u` seats (`root_z = -0.26u`); furniture/props match `catalog.scale_table` dimensions.
- [ ] All 7 gate points pass on stills; signs/captions inside safe box; no clipping.
- [ ] Shot variety: no angle/location repeated >2 consecutive beats.

Next: [qa-gates.md](qa-gates.md) · [asset-standard.md](asset-standard.md) · [`skills/in-this-town/references/blender.md`](../skills/in-this-town/references/blender.md)
