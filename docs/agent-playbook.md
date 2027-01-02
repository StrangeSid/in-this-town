# Agent Playbook

Operating guide for AI agents (coding, story, voice, staging, QA) working in this repo. The goal is fast, independent iteration on one episode without breaking shared infrastructure or stepping on other workers.

## Roles & hand-offs

```mermaid
flowchart LR
  SA["Story Architect: script, beat sheet, shot cards"] --> VT["Voice/Timing Engineer: cast, TTS, alignment, plan.json"]
  VT --> ST["Stager/Animator: blender characters + shots, stills, frames"]
  ST --> QA["QA Auditor: gates, onset sheet, full watch, sign-off"]
```

| Role | Owns | Reads first | Produces | Gate focus |
|---|---|---|---|---|
| **Story Architect** | `script.md`, `episode.json -> lines[]`, `cast`, `scenes`, `audio/lines_txt/*`, `templates/shot_card.md` rows | [story-format.md](story-format.md), [`references/script.md`](../skills/in-this-town/references/script.md) | Locked script, cast list with visual signatures, per-line QA table, shot cards | G1, schema validation |
| **Voice/Timing Engineer** | `cast` presets, voice generation, alignment, `plan.json`, `beds`, `sfx_cues` | [voice-and-audio.md](voice-and-audio.md), [`references/voice-and-audio.md`](../skills/in-this-town/references/voice-and-audio.md) | `audio/lines/*.mp3`, `voice_samples/`, `words.json`, `plan.json`, `audio/sfx`, `audio/beds` | G2, pitch ratios, plan schema |
| **Stager/Animator** | `episode.json -> blender.characters / shots` | [animation-and-cinematography.md](animation-and-cinematography.md), [asset-standard.md](asset-standard.md), [`references/blender.md`](../skills/in-this-town/references/blender.md) | `stills/<shot_id>.jpg`, `frames/%06d.jpg` | G3 + 7-point gate, G4 |
| **QA Auditor** | `qa/` evidence review, final MP4 review, sign-off report | [qa-gates.md](qa-gates.md), [`references/qa.md`](../skills/in-this-town/references/qa.md) | Gate report, onset review, scene-by-scene watch notes, sign-off | G1–G6, Stage 9 delivery check |

One agent may fill multiple roles sequentially. **Do not skip a hand-off artifact** (e.g., Stager starts before `plan.json` exists; QA signs off without watching the final MP4).

## Stage routing: load only what you need

| Current task | Load these docs / references | Primary tools | Required output before next stage |
|---|---|---|---|
| Write/revise script | [story-format.md](story-format.md), [`references/script.md`](../skills/in-this-town/references/script.md), [`templates/script_template.md`](../templates/script_template.md) | Edit `script.md`, `episode.json`, `audio/lines_txt/*` | G1 pass, schema valid |
| Voice / audio / timing | [voice-and-audio.md](voice-and-audio.md), [`references/voice-and-audio.md`](../skills/in-this-town/references/voice-and-audio.md) | `gen_voice.py`, `qa_transcribe.py`, `build_plan.py`, `gen_audio.py` | G2 pass, `plan.json` valid, centroid checked |
| Stage / animate (primary) | [animation-and-cinematography.md](animation-and-cinematography.md), [asset-standard.md](asset-standard.md), [`references/blender.md`](../skills/in-this-town/references/blender.md) | `render_blender.py`, `animations.py` | Stills pass 7-point gate, G4 pass |
| Legacy Studio staging | [`references/camera-and-places.md`](../skills/in-this-town/references/camera-and-places.md), [asset-standard.md](asset-standard.md#legacy-roblox-studio-faces-faces-root) | `stills.py`, `render.py`, `make_faces.py`, `robux_lib.lua` | Stills reviewed, frames complete |
| Assemble / QA / deliver | [qa-gates.md](qa-gates.md), [workflow.md](workflow.md#stage-7-notes-assembly-flags), [`references/qa.md`](../skills/in-this-town/references/qa.md) | `assemble.py`, `qa_gate.py` | G5, G6 pass, onset sheet + full watch, sign-off |
| Speed up iteration / refactor | [iteration-playbook.md](iteration-playbook.md), [architecture.md](architecture.md), [roadmap.md](roadmap.md) | targeted flags, schema validation | No regressions on reference episodes |

If a task only touches one stage, do **not** reload the whole docs tree; load that stage's doc + skill reference.

## Manifest & catalog editing contract

- **Edit `episode.json` first**; every downstream artifact derives from it. Keep `script.md` as human documentation, not a tool input.
- **Line sync**: every `lines[]` entry `{slug, speaker, text, pause_after?}` must have a byte-equivalent `audio/lines_txt/<slug>.txt`; current voice tools read the txt files. Never edit only one side.
- **Cast prefixes**: line slug must start with its `speaker` key from `cast` (`n01_s1` → `n`). `gen_voice.py` picks the longest matching prefix.
- **Scene IDs**: `scenes[].id` must match `blender.shots[].id` for plan-driven timing (`S1`, `S2`, …). Use `S1,S2` (shot IDs) for `--scenes` in Blender, never `1,2`.
- **Catalog-only assets**: only use asset names listed in [`assets/catalog.json`](../assets/catalog.json) (archetypes, hairs, accessories, worlds, VFX, props, sets, face expressions, animations, poses, cameras, moods, SFX, beds, voice presets). Never invent asset names in manifest edits; request/add them through the asset workflow under lock ([asset-standard.md](asset-standard.md)).
- **Colors**: sRGB `0..1` arrays in `blender.characters.<id>.colors`; renderer converts to linear.
- **Character look lives in `blender.characters[id]` only**; per-shot entries override staging/acting only (`pos`, `yaw`, `face`, `anim`, `pose`, `talking`, ...). Do not duplicate color/hair config per shot.
- **Precedence**: valid `anim` wins over `pose`/`pose_end`; valid `cam_end` wins over `cam_move`; `talking` defaults true for `talk`/`talk_excited`/`argue`; `auto_blink` defaults true except `--stills-only`.
- **No hardcoded episode data in shared tools**. If a tool needs episode-specific information, add a manifest field rather than branching on a slug/scene ID (and see [roadmap.md](roadmap.md)).
- **Schema validation** before expensive stages; do not "fix" a schema error by loosening the schema unless the contract genuinely changes (and update docs/templates).

## Where to spend model effort (polish checklist)

Spend tokens on the few things that move retention and clarity; avoid burning effort on infrastructure the repo already standardises.

| High-leverage polish | What good looks like | Avoid |
|---|---|---|
| **Hook & twist** | Frame 0 shows hero + rule object; rule heard `<= 3 s`; twist uses rule against itself near ~74% | Burying the rule; twist that needs a new rule/character; generic cliffhanger without rule callback |
| **Plants & payoffs** | 2–6 concrete plants before trouble, all paid off, rule wording reused | New objects introduced only at the payoff; unfired plants |
| **Faces & timing** | Face changes on anchor words; `talking`/`anim` match line emotion; cut lands on word start; hold `0.4–0.6 s` on final beat | Neutral faces during emotional lines; dead air; `talking` on non-talking reactions |
| **Shot variety** | Wide → medium → OTS → CU rotation; camera moves almost every shot; 2+ characters often | Same angle/location >2 beats; parked static camera; empty establishing frames |
| **Silhouette & lighting** | Signature hero look distinct from extras; dark outfits rim-lit on lighter/DoF background; consistent mood | Raw cubes/flat primaries; black-on-black silhouettes; abrupt grade shifts |
| **Captions & SFX** | One-word `pop` on beat, stress/name/number yellow, inside safe zone, no sign/face collision; SFX accent anchor words; bed ducked | Caption walls/2–4+ word lines; captions over signs/faces; SFX louder than voice; un-ducked bed |
| **Visual identity (Rule #284)** | Recurring characters carry one fixed outfit/hair/accessory signature and read clearly against background extras | Name overlays; changing look between scenes; extras drawn as loudly as leads |

## Shared-resource lock protocol (Rule #283)

**Default rule:** you only edit `episodes/<slug>/`. Everything else is shared.

1. **Private by default**: `episodes/<slug>/` (manifest, script, audio, frames, stills, renders, qa) belongs to the active worker for that episode. Never edit another episode's folder or read/consume its in-progress outputs without permission.
2. **Shared paths need a lock**: `tools/`, `schemas/`, `templates/`, `assets/` (packs, faces, catalog), `skills/`, `docs/`, `faces/`, top-level `Makefile`/`requirements.txt`.
3. **Before touching shared material**:
   - Check whether another worker is active on that path (ask the user/lead when in doubt).
   - State your claim: files you will change, why, and expected duration.
   - Confirm no render/assembly is currently reading the `.blend` packs if you will regenerate them.
4. **Atomic-ish edits**: small focused diffs; don't reformat unrelated files; never regenerate `assets/blender/*.blend` packs or faces while a render or catalog refresh is running.
5. **If someone else is using it**: wait, pick a different task, or ask the user to clear/assign ownership. Never "work around" by copying shared material into a fork such as `tools_local/` (that caused drift before).
6. **Release explicitly**: in your handoff, list shared files touched, whether regeneration occurred, and that you're done with the lock.
7. **Hard prohibits**: touching any directory reserved for another agent; running asset generators during another agent's render; leaving shared files half-regenerated.

## Task brief template

Copy when delegating or starting a task:

```markdown
### Task — <slug> / <stage>
- Role: Story Architect | Voice/Timing Engineer | Stager/Animator | QA Auditor
- Goal: <one sentence, observable outcome>
- Inputs: episodes/<slug>/episode.json (current), <scripts/lines/plan refs>
- Scope allowed: <episodes/<slug>/... | shared paths + lock claim>
- Do not touch: other episodes, shared assets (unless locked), reserved paths
- Required gates: <G1 | G2 | G3+7pt | G4 | G5+G6 | full watch>
- Constraints: Rules #283 (locks), #284 (visual identity), #285 (Kokoro tape/voices), #286 (end-to-end QA)
- Definition of done: <artifacts + gates pass + report below>
- Report back to: <agent/user>
```

## Handoff / completion report template

```markdown
### Handoff — <slug> / <stage>
- Status: DONE | BLOCKED | NEEDS REVIEW
- Summary: <what changed and why, 2-3 lines>
- Files changed:
  - episodes/<slug>/... (private)
  - shared: <none | list + lock released?>
- Commands run:
  - `<command>` → <result>
- Evidence / outputs:
  - <paths to stills, frames, qa files, MP4>
- Gate results:
  - G1: <PASS/FAIL/N/A + numbers>
  - G2: <PASS/FAIL/N/A + avg wpm, gaps, sim flags, centroid ratios>
  - G3 + 7-point: <PASS/FAIL/N/A + notes>
  - G4: <PASS/FAIL/N/A + frame counts>
  - G5: <PASS/FAIL/N/A + LUFS/TP/LRA>
  - G6: <PASS/FAIL/N/A + format, onset sheet reviewed?>
  - Stage 9 full watch: <PASS/FAIL/N/A + scenes/lines present?>
- Open issues / roadmap gaps hit:
  - <issue + link to roadmap item>
- Assumptions / next step:
  - <next recommended action or agent>
```

## Agent anti-patterns

- Delivering a video you have not watched scene-by-scene (Rule #286) or calling a render done when a gate failed.
- Using a slow/default TTS voice or a single voice for all characters; skipping centroid/rate verification (Rule #285).
- Adding name overlays instead of distinct visual character design (Rule #284).
- Editing shared tools/assets/templates while another agent is using them, or duplicating shared code into a fork (Rule #283).
- Rendering before `plan.json` exists, or ignoring `--work` and falling back to `episodes/01-mini-tear-tax`.
- Inventing asset names or manifest fields not in `assets/catalog.json` / `schemas/`.
- Using debug flags (`--no-duck`, `--allow-partial`, `--samples` below 24) in a final delivery.
- Treating stale docs as truth when tool output disagrees — check [architecture.md](architecture.md) and the tool's printed evidence.

Related: [workflow.md](workflow.md) · [iteration-playbook.md](iteration-playbook.md) · [roadmap.md](roadmap.md) · [`AGENTS.md`](../AGENTS.md)
