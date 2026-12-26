# Open-Source Ecosystem and House Standard

What exists, what we adopt/adapt/reject, and why this project is Blender 5.x + `episode.json` + local Kokoro + automated QA. Evidence tags as in [story-patterns-and-hooks.md](story-patterns-and-hooks.md).

## 1. Studied repos, tutorials, and generators

| Source | Type / licence `[documented]` | What it actually is | Trust level |
|---|---|---|---|
| `CocajolaOffical/town-story-engine` | Code engine, MIT, commit `709befb` | `plan.json` + timings → spring keyframes → Blender EEVEE frames → ffmpeg captions/music/foley. Cast `avatars_classic`, camera system, `check` (blocked/tiny/cut-off/facing/weak-hook), 142-file SFX lib, `foley.py` distance/surface rules | **Primary reference engine** — site samples match it directly `[measured]` |
| `viewgum/in-this-town-story-skill` | Script skill, CC BY 4.0, commit `c54c218` | 11 beats, 7 twist kinds, 6 music cues, `check.mjs` linter (rule-first). Measured on 30 transcripts/15 reads | Script doctrine source; linter diverges from site library — see §3 |
| `laSenu/roblox-in-this-town` | Studio craft docs (GitHub) | Real Roblox Studio workflow: Creator-Store kits (scripts stripped), R6 + drawn faces, light presets (day/golden/blue/night), shot grammar, FOV/framing math, 1–3-word lower-third captions | Best Studio-side numbers; our Blender look targets its outcomes, not its capture path |
| `Stupi9/snx-style-skills` | Style skill (GitHub) | Measured targets: classic R6 + HD faces, cut median 1.4 s, 1-word DM Sans caption ~69% height, no static/DOF/dissolves/R15 | Useful targets; proportions claim conflicts with Version Six (see §2) |
| `vladgermanyuk/in-this-town-3d` (+ Maple Hollow brandbook) | Blender-style project/brandbook | "Roblox-style, no Roblox assets"; claims 318-Short teardown: 259 wpm, 1.28 s median shot, brightness 0.43, saturation 0.47, bed −6.9 dB, 19 SFX/min, −14.2 LUFS, ~70% show rule as interface | Third-party measurements — treat as targets, not proof `[documented: third-party]` |
| `Harishisonline/rblx-animates-skill` | Voice spec (GitHub) | Fast narrator 4.05–4.65 wps, pitched voice, −14 LUFS | Corroborates 264 wpm house clock |
| Tutorials: Version Six / Kreelux / Jack Bennett / ChefRecaps / Zdeno Mucina / 2OzKids / Showrov | YouTube (transcripts read) | Mostly Claude-Code → Blender-Python or browser-3D; only 2OzKids truly uses Studio MCP→OBJ→Blender. Consensus: rule→examples→hero→break→twist, word-timed cuts/captions, face swaps, moving camera | Learnings transferable; toolchains mostly not ours (see §2) |
| Tutorials: Crealix AI (+ StoryToonAI/bloxdevguides vendors) | Vendor/product tutorials | All-in-one AI generators ($/credit), "one word middle of screen", alien voice default, "numbers" bed default | Promotional — signals only, never evidence |
| `inthistown.io` | Commercial generator (Cloudflare/TanStack, Modal highlights, Codex+Blender full films) | Private extended fork of town-story-engine (Blender 5.3, ~23 places, weather, screen FX, AI director), Kokoro voices, 5 bespoke beds. Free script/voice tools; paid film $7.99/180 cr starter | **Benchmark, not dependency.** Samples are hand-written fixture plans, not average one-click output `[documented: bundle notes]` |

Key structural fact `[measured]`: the winning look is **deterministic Blender EEVEE animation driven by a plan + word timings**, not AI video generation. Characters/props stay consistent because nothing is generatively re-imagined per frame.

## 2. Tutorial consensus vs measured conflicts — and our resolution

| Axis | Consensus / conflict | Evidence | **House standard (resolved)** |
|---|---|---|---|
| Toolchain | 6/8 tutorials: Claude→Blender/browser code; Studio is minority (2OzKids, Showrov-manual) `[documented]` | 6/8 measured hits are Blender-style cinema, only 1/8 raw Studio `[measured]` | **Blender 5.x local render** from `episode.json` plans; Studio only as asset reference |
| Camera height | laSenu: raised player camera looking down. Brandbook: thigh-height looking up 10–20° `[documented: conflict]` | Hits use both: aerial/high for geography, low for hero/giants `[measured]` | **Both registers deliberately:** high/wide establishes place, low/eye-level for hero awe, close for feeling |
| R6 proportions | snx: classic 6-block R6. Version Six: legs≈body height, elbows/knees, fabric clothes `[documented: conflict]` | Hits: recognisable R6 silhouette + mesh hair/clothing/colour identity `[measured]` | R6-readable rig + shaped hair, textured outfits, one signature colour/garment per lead |
| Caption placement | Vendor tutorials: middle of screen. Kreelux/ChefRecaps/laSenu: low. **All 8 measured hits: lower third/lower-middle** `[measured]` | Site band 55–63% height `[measured]` | **Lower third only**, centre (504, 1140) @1080×1920, safe zone x120–888/y288–1248 `[documented: local]` |
| Lighting saturation | Mark Tremmel handbook: dusk/faded, saturation −0.3. Hits + Version Six: pure-white sun, blue spill, saturated `[measured]` | Hit saturation 0.45–0.75 inside one colour world/place `[documented: laSenu]` | **Bright saturated per-place mood** (day / blue night + warm windows / golden); never global faded grade |
| Voice tone | Vendor guides: deadpan narrator. Measured: fast lively 258–288 wpm, pitch-up `[measured]` | Site films 252–267 wpm `[measured]` | **Deadpan writing, fast pitched delivery:** local Kokoro tape 1.30 narrator, 264 wpm incl. pauses |
| Frame rate | Kreelux 24 fps; snx + 6/8 hits 60 fps; In This Town channel 30 fps; one 3:4 outlier `[measured]` | Site engine renders 24 fps `[documented: repo]` | **30 fps house default** (catalog), 1080×1920 9:16; 24–60 acceptable, never 3:4 |

Agreements we simply adopt: story skeleton (rule→examples→personal turn→twist/callback), rule visual in first ~1.5–2 s, cuts on spoken words every ~1.2–1.8 s with camera always moving, drawn-face swaps on stressed words, background life in every place, −14 LUFS voice-led master, loop/callback ending with no end card `[measured]` `[documented]`.

## 3. Adopt / Adapt / Reject matrix

| Item | Verdict | Why |
|---|---|---|
| `plan.json` word-anchored staging (`wN`), `timings.json` master clock | **Adopt directly** (concept + schema shape) | Cuts/captions/actions lock to word onsets within 0.02–0.06 s `[measured]`; our `episode.json` + `build_plan.py` (0.22/0.45 s gaps) is the local equivalent |
| Spring keyframe animation, face-swap expressions, never-still camera (push/crane/whip) | **Adopt directly** | Deterministic, editable, consistent cast; core of the proven look `[documented: repo]` |
| Blender EEVEE PNG-frame render → ffmpeg (x264 CRF17, loudnorm) | **Adopt directly** | Sample encodes match (H.264/yuv420p, AAC 48 kHz) `[measured]`; locally owned, no per-film fees |
| 11-beat skeleton + 7 twists + 6 music cues (viewgum) | **Adapt concept** | Beat percentages (trouble 35%/idea 64%/twist 74%) are gold; rule-first FAIL is not — site library is hook-first 10/12 `[measured]`. Our `beat_check.py`: rule by line 2, G1 ≤400 w |
| 5 site music beds (function per style) | **Adapt concept** | Functions proven by envelope match `[measured]`; files are site assets — we use 9 procedural `bed_*` WAVs mapped 1:1 by function (see voice recipes) |
| `foley.py` rules (visible steps, distance gain, whoosh on place change) | **Adapt concept** | Rules are right; 142-file library compresses to our 13 SFX cues on visible events only |
| laSenu Studio numbers (FOV tables, light presets, framing math) | **Adapt concept** | Numbers target outcomes (face readability, saturation 0.45–0.75, no DOF) that Blender must hit via its own lights/grade |
| Brandbook targets (1.28 s shots, −14.2 LUFS, rule-as-interface ~70%) | **Adapt as targets** | Third-party claims `[documented]`; consistent with measured films, useful QA references |
| Roblox Studio as render path (player camera, SurfaceGui faces) | **Reject as production path** | Only 1/8 hits is raw Studio; slow, capture-bound, face-card hacks. Keep Studio knowledge, render in Blender |
| AI-video generators / one-click vendor tools (Crealix et al.) | **Reject** | Promotional defaults contradicted by measurement (mid-screen captions, alien voice); no plan/timing ownership `[documented]` |
| Edge-TTS default / ElevenLabs paid voices | **Reject** | Site-proven Kokoro tape-speed chain is free, local, reproducible; ElevenLabs prosody not needed at 264 wpm narration |
| `inthistown.io` paid full-film path | **Reject as dependency** (benchmark only) | $1.33–$7.99/film, no scene export, fixture-polished samples `[documented]`; we own the same engine class locally under MIT |

## 4. Why our stack is what it is

**Blender 5.x + `episode.json` + local Kokoro + automated QA gates** — each choice kills a measured failure mode:

1. **Blender 5.x (EEVEE)** — the proven films' actual path `[measured]`; deterministic frames, exact prop/text stability, parallel segment renders. AI video cannot hold characters, counters, or sign text between frames.
2. **`episode.json` plans** — one editable source for lines, cast, set, actions, camera; word-anchored like `town-story-engine`'s `plan.json`, so QA can catch blocked/tiny/back-of-head/weak-hook *before* render (their `check` doctrine `[documented: repo]`, our `scripts/beat_check.py` + `validate_episode.py` + QA gate).
3. **Local Kokoro** — the site's own voice family `[measured: variants/centroids]`; tape-speed presets per role in [catalog](../assets/catalog.json), one-word timings feed captions/cuts. No per-character API cost, no queue latency.
4. **Automated QA gates** — G1 word/runtime ceiling (400 w / 90.9 s), beat/linter checks, loudness contract (−14 LUFS, TP ≤−1), safe-zone captions, and end-to-end scene-by-scene verification of the final render. The failure mode this prevents is real: silent missing scenes and slow flat-voice cuts reaching delivery `[documented: local project rules]`.

Revisit triggers: raise G1 only with a deliberate gate change (120 s needs ~528 w); revisit fps if render budget allows 60; revisit beds only with CC0/permissive replacements re-verified at −14 LUFS.
