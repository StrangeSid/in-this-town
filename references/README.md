# References — In This Town production archive

Practical look, staging, story, audio, and ecosystem references for this repo's Blender pipeline. Read the file for the job, not start to finish.

## Index

| File | Covers |
|---|---|
| [inthistown-io-teardown.md](inthistown-io-teardown.md) | `inthistown.io` product + pipeline architecture, 8-film measurements, word-locked cuts, cast/set reuse, public engine vs site fork vs this repo |
| [viral-look-bible.md](viral-look-bible.md) | Cross-platform visual study: YouTube Shorts + Instagram Reels hits, Reels-vs-Shorts deltas, translation into this repo's Blender settings, top-5 upgrades |
| [cast-and-staging-recipes.md](cast-and-staging-recipes.md) | Copy-paste shot grammar + 8 rule-effect staging recipes as valid `episode.json` `blender.shots[]` snippets; silhouette recipes for lead/sidekick/authority/elder/kid/extra |
| [story-patterns-and-hooks.md](story-patterns-and-hooks.md) | Hook/rule structures, beat templates, twist types (Worker C) |
| [script-blueprints.md](script-blueprints.md) | Full script blueprints by length/style, word budgets, linter rules (Worker C) |
| [voice-and-music-recipes.md](voice-and-music-recipes.md) | Kokoro casting/tape-speed, pacing to ~264 WPM, music beds, ducking, loudness targets (Worker C) |
| [open-source-ecosystem.md](open-source-ecosystem.md) | Public repos (`town-story-engine`, story skills, `laSenu/roblox-in-this-town`), licenses, what to borrow (Worker C) |

Repo-native companions: [../docs/roadmap.md](../docs/roadmap.md) (open gaps P0–P2), [../assets/catalog.json](../assets/catalog.json) (authoritative asset registry), [../schemas/episode.schema.json](../schemas/episode.schema.json) (manifest contract), [../episodes/01-mini-tear-tax/episode.json](../episodes/01-mini-tear-tax/episode.json) (Blender-canonical sample episode).

## Evidence tags

Every factual claim carries one tag. Treat `[inferred]` as a starting point to verify in stills, never as spec.

| Tag | Meaning |
|---|---|
| `[measured]` | Produced by instruments in the underlying studies: ffprobe/ffmpeg loudness and cut detection, word timestamps, frame analysis, live UI probes, view counts pulled on the research date |
| `[documented]` | Stated on public pages, in public repo code/README, or in public client bundles (site privacy/pricing/changelog copy, MIT engine source, creator descriptions) |
| `[inferred]` | Reasoned from the above; not directly observed (e.g. private server internals, camera intrinsics, recipe lens values) |

## Quick routing

| Polishing… | Open first | Then |
|---|---|---|
| Hook (first 1.5 s) | [viral-look-bible.md](viral-look-bible.md) §Dominant traits + Top 5 | [cast-and-staging-recipes.md](cast-and-staging-recipes.md) template 1 (frontal hero+role) |
| Story / beats / twist | [story-patterns-and-hooks.md](story-patterns-and-hooks.md) | [script-blueprints.md](script-blueprints.md); beat percentages in [inthistown-io-teardown.md](inthistown-io-teardown.md) §Architecture |
| Staging / shot grammar | [cast-and-staging-recipes.md](cast-and-staging-recipes.md) templates 1–7 | [inthistown-io-teardown.md](inthistown-io-teardown.md) §Camera program |
| Rule-effect visuals (sink, ice, gold, countdown…) | [cast-and-staging-recipes.md](cast-and-staging-recipes.md) §Rule-effect recipes | [inthistown-io-teardown.md](inthistown-io-teardown.md) §World and effects |
| Lighting / palette / mood | [viral-look-bible.md](viral-look-bible.md) §Translation to this repo | [cast-and-staging-recipes.md](cast-and-staging-recipes.md) per-template `mood` |
| Cast identity / silhouettes | [cast-and-staging-recipes.md](cast-and-staging-recipes.md) §Silhouette recipes | [inthistown-io-teardown.md](inthistown-io-teardown.md) §Cast reuse |
| Captions | [viral-look-bible.md](viral-look-bible.md) §Reels vs Shorts (`safe_zone`) | [voice-and-music-recipes.md](voice-and-music-recipes.md) for timing source |
| Audio (voice, beds, mix) | [voice-and-music-recipes.md](voice-and-music-recipes.md) | [inthistown-io-teardown.md](inthistown-io-teardown.md) §Voice and audio |
| Asset packs / props / sets | [../assets/catalog.json](../assets/catalog.json) | [cast-and-staging-recipes.md](cast-and-staging-recipes.md) (all names there are catalog-verified) |
| How the reference site works / what to build next | [inthistown-io-teardown.md](inthistown-io-teardown.md) §Differences + Takeaways | [../docs/roadmap.md](../docs/roadmap.md) |

## Provenance

Synthesized Dec 2026 from public pages and client bundles of `inthistown.io`, public repos (`town-story-engine`, `laSenu/roblox-in-this-town`, story skills), instrumented measurement of 8 site sample films and 8 YouTube Shorts hits, thumbnail/grid studies of Instagram Reels, and an instrumented creator-confession tutorial Reel by @inthisvillagestories (2027-01-02; stack/prompt claims `[documented]`, its own craft `[measured]`). The raw external research archive is **not bundled in git**; this folder keeps only the distilled, repo-native conclusions. Sample-film numbers are 540×960 preview encodes `[measured]`; view counts are point-in-time pulls and move fast `[documented]`.

> [!NOTE]
> Private server code, prompts, and queues of `inthistown.io` were not observed. Architecture claims about them are `[documented]` from its privacy page/bundles or `[inferred]` — see the teardown's evidence limits.
