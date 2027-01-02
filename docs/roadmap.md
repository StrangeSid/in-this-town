# Roadmap

Known gaps, refactors, and upgrades that make the pipeline faster to iterate and safe for multiple concurrent episodes. Items marked **DONE in this repo** were added during the standalone extraction; everything else is open. "Legacy" items below refer to the source workspace's legacy Studio/Python pipeline; in this standalone repo, `episodes/01-mini-tear-tax/` is the clean Blender-canonical reference (alongside `episodes/00-*`), while legacy Studio keys remain supported in the schema and tools.

## What this repo already fixes

| Drift / gap in legacy workspace | Resolution in this repo |
|---|---|
| No manifest schema or validator | `schemas/episode.schema.json`, `schemas/plan.schema.json`, `scripts/validate_episode.py` (catalog + manifest + `lines_txt` sync + cast/scene/plan/bed/SFX/Blender checks), canonical `lines[]` in templates, CI workflow `.github/workflows/validate.yml` with unit tests (`scripts/tests/`) |
| Story checks lived only in template prose | `scripts/beat_check.py` (`make beat` + CI): G1 word budget/runtime, rule-line placement, median/max line length, last-line length, quotes, "Now" placement, banned phrases |
| No asset registry | `assets/catalog.json` as authoritative machine registry |
| Fixed `/tmp/robux_*` temp files in `gen_voice.py` | Work-local `.tmp` scratch |
| Stale docs/sidecars (`voice_meta.json`, `transcripts.json`, `audio_plan.json`, `timing_plan.json`) | Docs match actual tools: line text in `audio/lines_txt/*.txt` (mirrored by `lines[]`), alignment writes `audio/words.json`, plan writes `plan.json`, `gen_voice.py` does not write `voice_meta.json` |
| `check.mjs` referenced but absent | Removed from the contract; validation lives in schemas + CI |
| Unclear asset layout | Packs, faces, hair, overlays, animations, poses, cameras, moods, SFX, beds, and voice presets documented and cataloged |
| Conflicting script/QA targets | Reconciled in [story-format.md](story-format.md), [workflow.md](workflow.md), [qa-gates.md](qa-gates.md) |
| No complete sample episode/templates | Blender-canonical `episodes/01-mini-tear-tax/` (30 s "apology bricks", 122 words / 18 lines), `episodes/_template/`, `templates/{episode.json,script.md,script_template.md,shot_card.md,plan_example.json}`, plus `00-asset-catalog/` and `00-anim-showcase/` |

## P0 — correctness & multi-episode safety

| # | Item | Problem today | Acceptance criteria |
|---:|---|---|---|
| P0-1 | **Unified manifest schema + sync check** *(DONE)* | Legacy Roblox keys (`places`, `cams`, `fill_scenes`) and `blender.*` mix; `lines[]` text vs `audio/lines_txt/*.txt` can drift; tools read txt files only | Done: `schemas/episode.schema.json` + `schemas/plan.schema.json` + `scripts/validate_episode.py` reject missing/invalid fields, unknown catalog assets, mismatched cast prefixes, `lines[]` ↔ `lines_txt` drift, and bad scene/shot/plan cross-references; `episodes/00-*`, `_template`, and `01-mini-tear-tax` validate in CI on every push. Remaining follow-up: make tools read `lines[]` directly (P0-6). |
| P0-2 | **Asset registry** *(DONE)* | No machine-readable list before; hair dir empty; asset names unverified | `assets/catalog.json` lists all packs, collections, assets, bone anchors, archetypes, faces, 20 animations, 13 poses, 8 cameras, 4 moods, 5 overlays, 13 SFX, 9 beds, voice presets; validator references it. |
| P0-3 | **Remove legacy Ep1 hardcoding from shared tools** | Legacy tools in this repo still carry source-workspace Ep1 coupling: `gen_audio.py` keys bed lengths to scene IDs `S2,S3,S4,S5,S7,S9,S12`; `assemble.py` slices `bed_numbers.wav` / `bed_piano_soft.wav` by `seg.g0`; `itt_config.py` defaults to `episodes/01-mini-tear-tax` | `gen_audio.py` derives lengths from `plan.json` scenes/total for any scene IDs; `assemble.py` has no filename-specific bed logic; tools require explicit `--work`/env (clear error instead of silently using the default episode); a new 2-scene episode generates and mixes beds with no warnings. |
| P0-4 | **16:9 encode + caption path** | `render_blender.py` supports `--aspect 16:9`, but `assemble.py` always cover-crops to 1080×1920 and G5/G6 hardcode 1080×1920 | `assemble.py` reads aspect/resolution from manifest/plan; covers-crops to 1920×1080 at 16:9 with safe-zone-aware captions; G6 expects manifest dimensions; a 16:9 test episode passes G5/G6 and 9:16 regression passes. |
| P0-5 | **Shared-asset lock protocol** | Multiple agents edit `tools/`, `episode.json`, and `.blend` packs without locks; asset generators overwrite whole `.blend` files mid-render | Lockfile/lease tool (e.g. `tools/lock.py` or Makefile targets) records owner + timestamp; `build_assets.py` refuses to run while a render lock is active; CI validates episode isolation; docs reflect the exact command. |
| P0-6 | **Single source for line text** | Editing requires updating `episode.json -> lines[]` and `audio/lines_txt/<slug>.txt` manually | Either `gen_voice.py`/`qa_transcribe.py`/G1 read `lines[]` directly, or a validate/sync step auto-generates `lines_txt` from `lines[]` and fails on drift. One edit path only. |
| P0-7 | **Migrate or archive source-workspace legacy episodes** | In the source workspace, Ep1 was legacy Studio-only, `00-*` were Blender-only, and Ep2 used a stale/forked `tools_local/`; stale `episode.json` structures persist there. This repo's `episodes/01-mini-tear-tax/` is the clean Blender-canonical reference (legacy Studio keys remain schema-supported). | When any source-workspace legacy episode is imported, it is either migrated to the unified Blender-canonical schema and reproducible with current tools, or clearly marked archived in `episodes/README.md`; no forked `tools_local/` enters this repo. |
| P0-8 | **No `/tmp` scratch** *(DONE in new `gen_voice.py`)* | Legacy used fixed `/tmp/robux_*` names that collide across concurrent workers | `grep -R "/tmp/robux"` returns nothing; temp files live under `<work>/.tmp` and clean up after success. |

## P1 — iteration speed & quality hardening

| # | Item | Problem today | Acceptance criteria |
|---:|---|---|---|
| P1-1 | **Per-episode asset overrides** | Only global `assets/blender/*.blend`; adding a custom prop/face/set means editing shared packs | Episode-local asset folder (e.g. `episodes/<slug>/assets/`) overrides shared packs by catalog name; manifest flag or precedence documented; validator accepts overridden names; shared packs untouched. |
| P1-2 | **Blender loading efficiency** | Whole `BouxR6` collection appended per character per shot; face textures reloaded per frame; `vfx_fireball_core` linked child not auto-appended | `vfx_fireball` spawns with core child; rig materials/textures cached; multi-character shot append overhead reduced with no visual regression on `00-asset-catalog`/`00-anim-showcase`. |
| P1-3 | **Wire overlays into assembly** | `tools/overlays.py` generates 5 overlay PNGs but nothing reads them | Manifest `overlays` cues (generator, params, shot/word timing, safe position) rendered in `assemble.py` or a compositing stage; previews vs final frames match; docs + tests. |
| P1-4 | **Automated G3 runner** | `--gates G3` prints SKIP; stills review is manual only | `qa_gate.py --gates G3` builds `qa/G3_stills_contact.png`, fails on missing/tiny/blank stills, reports per-shot status; 7-point checklist remains the manual gate. |
| P1-5 | **G2/G6 hardening** | G2 `sim<0.85` is flagged but not hard-fail; G6 onset extraction scales raw `g1-g0` to MP4 duration, so timing can drift with frame-count differences | G2 hard-fails on similarity below threshold (with explicit `--allow-sim` override); G6 uses actual output timeline from `assemble.py`/`plan.json`; onset frames land within 1 frame of true scene start in test episode. |
| P1-6 | **Honor `pause_after` in `build_plan.py`** | `lines[]` documents `pause_after?`, but `build_plan.py` uses fixed gaps (`0.22` / `0.45`) only | `build_plan.py` reads `pause_after` (clamped to documented range) or the field is removed from schema/template; timing docs/tests match implementation. |
| P1-7 | **Voice validation in gate + pitch ratios** | `gen_voice.py` only warns (`PITCH-WARN`, `WPM-WARN`) and does not persist ratios; G2 doesn't know pitch or cast distinctness | Preflight checks every line slug resolves to a cast prefix and `speaker`; narrator voice differs from character voices; per-line WPM/centroid saved to `audio/voice_qa.json` (or similar) and surfaced in G2 evidence. |
| P1-8 | **Portable caption font path** | `assemble.py` hardcodes macOS `/System/Library/Fonts/Supplemental/Arial Black.ttf` | Configurable `--font` / bundled or discovered font with fallback; identical caption layout on Linux CI/container; docs updated. |
| P1-9 | **Plan/render drift guard** | If `plan.json` scene IDs don't match `blender.shots[].id`, shots silently fall back to `duration` | Preflight/QA check warns (or fails) on unmatched shot IDs when `plan.json` exists; G4 maps frames against intended shot IDs. |

## P2 — scale, tooling & polish

| # | Item | Problem today | Acceptance criteria |
|---:|---|---|---|
| P2-1 | **Three.js / Studio route cleanup** | Three.js fallback (`gen_3js_audio.py`, `threejs_seg2scene`) is under-documented; Studio capture duplication; `render.py --scenes` expects scene IDs vs Blender shot IDs; `make_faces.py` doesn't generate `screen_face.png` | Decide keep-or-archive for Three.js; if kept, parity doc + smoke test; unify `--scenes` semantics across renderers or document clearly; fix or deprecate `screen_face.png` generation. |
| P2-2 | **Script checker CLI** *(DONE in `scripts/beat_check.py` for G1 words/runtime, rule line, median/max line length, last line, quotes, Now, banned phrases; percentage timing checks remain manual)* | Story checks lived only in template prose; `scripts/beat_check.py` now enforces the structural checks (`make beat`, CI on `01-mini-tear-tax`), but beat-percentage windows (trouble ≈35%, idea ≈64%, twist ≈74%, "Now" ≥80%) are still manual | Extend `scripts/beat_check.py` to validate percentage beat windows/positions (trouble/idea/twist/Now) alongside the existing checks; exits non-zero on violations; documented in story-format and run in CI. |
| P2-3 | **Catalog & showcase regeneration** | `00-asset-catalog/stills/` and `00-anim-showcase/episode.json` are manually refreshed | Script/target regenerates catalog stills + animation showcase and verifies against `assets/catalog.json`; CI checks catalog names match `.blend` contents. |
| P2-4 | **Beds & mix refactor** | 9 procedural beds; source-workspace Ep1 scene-ID lengths (`S2,S3,S4,S5,S7,S9,S12`) and filename special-cases still in `gen_audio.py`/`assemble.py`; ducking constants hardcoded in `assemble.py` | Plan-derived bed looping for any episode; optional per-episode mix/duck settings (threshold/ratio/attack/release, gain trim); non-reference episode bed loops seamlessly and passes G5. |
| P2-5 | **Parallel render + fast previews** | Blender renders shots sequentially; full preview and final use same resolution | `render_blender.py --jobs N` shot parallelism and/or `--scale 0.5` preview flag; deterministic output; measured wall-time reduction on multi-shot episode. |
| P2-6 | **Concurrency tooling at scale** | Lock protocol is documentation + convention only | Lock status/list/stale-expiry helpers; episode ownership reflected in handoff; CI lint for cross-episode edits. |
| P2-7 | **Legacy face/docs cleanup** | Root `faces/` retains legacy `screen_*` assets; some reference docs still describe old workflows | `faces/README` or asset-standard note is the only reference needed; unused legacy files marked; `skills/in-this-town/references` stays in sync with `docs/` (single-source or cross-linked). |

## Prioritization rule of thumb

1. **P0 first**: any change that can corrupt another episode, silently render wrong aspect/frames, or block concurrent workers.
2. **P1 next**: improvements that shorten the edit→preview→verify loop or close QA blind spots (G3/G6/overlay wiring).
3. **P2 last**: scale/performance polish once 2+ new episodes ship through the full loop cleanly.

Related: [architecture.md](architecture.md#current-implementation-constraints) · [iteration-playbook.md](iteration-playbook.md) · [qa-gates.md](qa-gates.md)
