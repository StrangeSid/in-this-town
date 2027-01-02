# AGENTS.md — Operating Rules for AI Agents

This repo produces *In This Town* 9:16 story shorts with deterministic code + data. Agents must protect shared infrastructure, follow the manifest contract, and never deliver unverified output.

## Scope & ownership (default)

- **Default editable area: `episodes/<slug>/` only** — the single episode you are assigned.
- **Shared paths need explicit permission / lock (Rule #283):** `tools/`, `schemas/`, `templates/`, `assets/`, `skills/`, `docs/`, `faces/`, `scripts/`, root config (`Makefile`, `requirements.txt`, `.gitignore`), CI workflows.
- **Never touch** another episode's folder, another worker's generated outputs, or any directory reserved for another agent.
- When you must change a shared file, follow the [Shared-resource lock protocol](#shared-resource-lock-protocol-rule-283) and report it in handoff.

## Read order & stage routing

Load **only** the docs/references for the stage you are actively working on; use [docs/agent-playbook.md](docs/agent-playbook.md) for the full workflow.

| Current stage / task | Load | Primary tools | Required evidence |
|---|---|---|---|
| Creative refs / external assets | [references/README.md](references/README.md) (winning film patterns, hooks, staging recipes, blueprints), [docs/external-assets-catalog.md](docs/external-assets-catalog.md) (CC0 animated packs & gated-source policy: never bypass CAPTCHAs/anti-bot/login walls) | `make external`, `scripts/list_external_assets.py` | Ref consulted before scripting/staging; external pack verified in catalog |
| Scaffold / manifest | [docs/architecture.md](docs/architecture.md#episodejson-manifest), [schemas/episode.schema.json](schemas/episode.schema.json), [templates/episode.json](templates/episode.json) | `make new`, `make validate`, `make beat` | Schema validation pass |
| 1. Script / story | [docs/story-format.md](docs/story-format.md), [skills/in-this-town/references/script.md](skills/in-this-town/references/script.md), [templates/script.md](templates/script.md), [templates/shot_card.md](templates/shot_card.md) | Edit `script.md`, `episode.json -> lines[]`, `audio/lines_txt/*.txt` | G1 pass (`make beat` + `qa_gate --gates G1`) |
| 2–4. Voice, alignment, plan | [docs/voice-and-audio.md](docs/voice-and-audio.md), [skills/in-this-town/references/voice-and-audio.md](skills/in-this-town/references/voice-and-audio.md) | `gen_voice.py`, `qa_transcribe.py`, `build_plan.py` | G2 pass, narrator centroid `>= 1.15x`, valid `plan.json` |
| 5. SFX & beds | [docs/voice-and-audio.md](docs/voice-and-audio.md#procedural-sfx--beds-toolsgen_audiopy), [docs/asset-standard.md](docs/asset-standard.md#voice-sfx--beds) | `gen_audio.py`, edit `beds` / `sfx_cues` | Mix review, G5 later |
| 6. Stage & animate (primary) | [docs/animation-and-cinematography.md](docs/animation-and-cinematography.md), [docs/asset-standard.md](docs/asset-standard.md), [skills/in-this-town/references/blender.md](skills/in-this-town/references/blender.md) | `render_blender.py`, `animations.py` | G3 + 7-point gate pass on stills; G4 |
| 6. Legacy Studio (secondary) | [skills/in-this-town/references/camera-and-places.md](skills/in-this-town/references/camera-and-places.md), [docs/asset-standard.md](docs/asset-standard.md#legacy-roblox-studio-faces-faces-root) | `stills.py`, `render.py`, `make_faces.py`, `robux_lib.lua` | Stills reviewed, frames complete |
| 7–9. Assemble, QA, deliver | [docs/qa-gates.md](docs/qa-gates.md), [docs/workflow.md](docs/workflow.md#stage-7-notes-assembly-flags), [skills/in-this-town/references/qa.md](skills/in-this-town/references/qa.md) | `assemble.py`, `qa_gate.py` | G5, G6, onset sheet, full scene-by-scene watch, sign-off |

## Manifest-first edits & validation

- `episode.json` is the single source of truth. Edit it before touching downstream artifacts.
- **Line sync:** every `lines[]` entry `{slug, speaker, text, pause_after?}` must have a byte-equivalent `audio/lines_txt/<slug>.txt`. Existing voice/alignment/G1 tools read the txt files.
- **Cast resolution:** `gen_voice.py` matches the **longest cast-key prefix** of the line slug. Prefix each slug with its speaker key (e.g. `narrator_01_hook` ↔ cast key `narrator`) and keep `lines[].speaker` equal to that key.
- **Scenes ↔ shots:** `scenes[].id` (e.g. `S1`) must match `blender.shots[].id` to inherit `plan.json` timing. Blender `--scenes` takes comma-separated **shot IDs** (`S1,S2`), not `1,2`.
- **Catalog-only assets:** use only names present in [assets/catalog.json](assets/catalog.json) (archetypes, hairs, accessories, world assets, VFX/props, sets, face expressions, animations, poses, cameras, moods, SFX, beds). Never invent asset names in manifest edits.
- **Character look lives in `blender.characters.<id>` only** (colors sRGB 0..1, hair, eye_color, bandage, accessories, scale, head_scale, hide_lapels). Per-shot entries override staging/acting only.
- **Precedence:** valid `anim` beats `pose`/`pose_end`; valid `cam_end` beats `cam_move`; `talking` defaults true for `talk`/`talk_excited`/`argue`; `auto_blink` defaults true except `--stills-only`.
- **No episode-specific branches in shared tools.** If tooling needs new information, add a manifest field + schema update (under lock) rather than hardcoding slugs/scenes.

### Validation commands

```bash
E=episodes/<slug>

make validate EPISODE=$E              # manifest schema + line/lines_txt/cast/catalog checks
python3 scripts/validate_episode.py "$E"   # same validator direct (supports --json, --quiet)
make beat EPISODE=$E                  # story beat / script checks
make test                             # repo unit tests (CI parity)
.venv/bin/python tools/qa_gate.py --work "$E" --gates G1
```

CI ([`.github/workflows/validate.yml`](.github/workflows/validate.yml)) runs unit tests, manifest validation, and the beat check. Do not start voice generation or renders on an invalid manifest.

## Project hard rules (non-negotiable)

| Rule | Requirement |
|---|---|
| **#283 Concurrency** | Never consume, modify, or build on a shared resource while another agent may be using it. Leave shared files untouched until ownership is confirmed; before touching shared material (assets, tools, `.blend` packs, episode outputs), confirm with the user/lead which assets are assigned where. |
| **#284 Visual character identity** | Identify characters visually, not with name overlays: give each character a distinct fixed look; make main and recurring characters slightly but consistently different from background characters so the audience recognizes them across shots/videos. |
| **#285 Kokoro TTS hard constraint** | Always generate narration with local Kokoro TTS in the fast, punchy tape-speed style of the reference (`am_adam` `1.30×`, centroid rise `>= 1.15×`; avg 252–267 wpm). Never a slower or default TTS voice. Verify rendered speech rate and pitch before delivery and use distinct Kokoro voices for narrator vs characters (never one flat voice). |
| **#286 End-to-end QA** | Before delivering a video, perform end-to-end QA on the final render: confirm every scripted scene and line actually made it into the cut (missing/silent renders have happened), watch scene-by-scene for pacing vs reference, cut unnecessary script elements, and never hand over an unverified video. |
| **7-point pre-render gate** | Before full render, verify stills: clean sightlines, grounded contact, silhouette separation, in-world sign clearance, caption safe-zone, shot variety, consistent stylised assets ([docs/qa-gates.md](docs/qa-gates.md#7-point-pre-render-anti-pattern-gate)). |
| **Delivery spec** | 1080×1920 @ 30 fps, H.264 `yuv420p` TV range (reject `yuvj420p`), AAC 48 kHz 160k, -14.0 ± 0.5 LUFS, TP `<= -1.0 dBTP`, LRA `<= 4.0 LU`; captions inside `x=120..888`, `y=288..1248`, centered `(504, 1140)`, max width 820 px. |

## Shared-resource lock protocol (Rule #283)

1. Confirm the target path is private to your episode (`episodes/<slug>/`) or that you hold/claim the lock for the shared path.
2. Before editing shared files (`tools/`, `schemas/`, `templates/`, `assets/`, `skills/`, `docs/`, `scripts/`), state the claim: paths, reason, expected duration. Do not edit while another worker is active on them or rendering from them.
3. **Never regenerate `.blend` packs / faces while any render or catalog preview is running.** Asset generation overwrites whole shared files.
4. Small, focused diffs only; no unrelated reformatting; no forked copies (`tools_local/`) to dodge locks.
5. If a resource is busy or ownership is unclear, stop and ask the user/lead; do not guess.
6. Release the lock in your handoff report (files touched, whether regeneration ran).

## Definition of Done (episode delivery)

- [ ] `episode.json` validates (`make validate EPISODE=$E`), `lines[]`/`lines_txt` synced, cast prefixes resolve, scenes ↔ shot IDs aligned.
- [ ] **G1 PASS** — `<= 400` words and est. `<= 90.9 s` at 264 wpm (or documented split/re-gate).
- [ ] **G2 PASS** — avg WPM 252–267, zero gaps `>= 0.80 s`; similarity `< 0.85` flags reviewed; narrator centroid `>= 1.15×`; distinct narrator/character voices.
- [ ] **G3 + 7-point gate PASS** — every `stills/<shot_id>.jpg` reviewed; character identity consistent; no clipping/sightline/sign/caption issues.
- [ ] **G4 PASS** — exact frame counts for every plan scene, zero missing.
- [ ] **G5 PASS** — MP4 integrated `-14.0 ± 0.5 LUFS`, TP `<= -1.0 dBTP`, LRA `<= 4.0 LU`.
- [ ] **G6 PASS** — 1080×1920, 30 fps, H.264 `yuv420p`, AAC 48 kHz; `qa/G6_line_onsets/onsets_sheet.png` inspected.
- [ ] **Stage 9 watch** — final MP4 watched scene-by-scene; all scripted scenes/lines present; pacing, captions, SFX/mix, identity, and ending verified.
- [ ] All outputs under `episodes/<slug>/`; no debug flags in final (`--no-duck`, `--allow-partial`, `--skip-captions`, preview-only `--samples`); shared assets clean/lock released.

## Handoff / report format

```markdown
### Handoff — <slug> — <stage/role>
- Status: DONE | BLOCKED | NEEDS REVIEW
- Summary: <2-3 lines: what changed, why>
- Files changed:
  - episodes/<slug>/... (private)
  - shared: <none | paths + lock released?>
- Commands run:
  - `<cmd>` -> <result>
- Evidence:
  - <stills/frames/qa/renders paths>
- Gates:
  - G1 <PASS/FAIL/N/A + words/est>
  - G2 <PASS/FAIL/N/A + avg wpm/gaps/sim flags/centroid>
  - G3+7pt <PASS/FAIL/N/A + notes>
  - G4 <PASS/FAIL/N/A + frame counts>
  - G5 <PASS/FAIL/N/A + LUFS/TP/LRA>
  - G6 <PASS/FAIL/N/A + format/onset sheet reviewed>
  - Stage 9 watch <PASS/FAIL/N/A + scenes/lines present>
- Open issues / roadmap gaps: <link docs/roadmap.md item>
- Next step: <who/what>
```

## Quick prohibited list

- Delivering an unverified MP4 or skipping any FAIL.
- Default/slow TTS, one voice for all roles, or shipping without centroid/rate verification.
- Name overlays instead of distinct visual character design.
- Hardcoding episode data into shared tools; editing shared files without a lock; touching archived/legacy or reserved paths claimed by others.
- Inventing asset names, manifest fields, or bypassing schema validation.
- Using `--no-duck`, `--allow-partial`, `--skip-captions`, or low-sample previews for the final delivery.

More: [docs/agent-playbook.md](docs/agent-playbook.md) · [docs/workflow.md](docs/workflow.md) · [docs/qa-gates.md](docs/qa-gates.md)
