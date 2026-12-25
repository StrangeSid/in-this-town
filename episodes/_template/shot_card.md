# Shot Card — `<SHOT_ID>`

Per-shot choreography card for Blender (`episode.json -> blender.shots[]`) and audio/caption hooks.

## Timing & Scene

| Field | Value |
|---|---|
| Shot ID | `______` (match plan scene ID to inherit voice-clock frames) |
| Line slug(s) | `______` (`narrator_…`, `hero_…`, `friend_…`) |
| Set | `______` (`set_arena`, `set_great_hall`, `set_infirmary`, `set_town_street`, `set_grass_stage`, `set_living_room`, `set_classroom`) |
| Mood | `______` (`day`, `sunset`, `night`, `indoor`) |
| Duration / timing | `______ s` (or `plan.json` scene `g0..g1`) |

## Camera

| Field | Value |
|---|---|
| `cam_start.pos` | `[x, y, z] = ______` |
| `cam_start.look` | `[x, y, z] = ______` |
| `lens` / `fstop` | `______ mm` / `f/______` (`0` disables DoF) |
| `cam_move` | `______` (`static`, `push_in`, `pull_out`, `pan_left`, `pan_right`, `orbit_subtle`, `impact_shake`, `handheld`) |
| `cam_end` (overrides `cam_move`) | `pos ______` · `look ______` · `lens ______` · `fstop ______` |

## Characters

| id | Archetype / look | pos (`x,y,z`) | yaw | face | pose / pose_end or anim (`anim_speed`) | talking | auto_blink |
|---|---|---|---|---:|---|---|---|---|
| ______ | ______ / hair, eye, accessories, colors | ______ | ______ | ______ | ______ | ☐ | ☐ |
| ______ | ______ | ______ | ______ | ______ | ______ | ☐ | ☐ |
| ______ | ______ | ______ | ______ | ______ | ______ | ☐ | ☐ |

## Props & VFX

| Kind | Asset | pos | yaw / scale | color |
|---|---|---|---|---|
| Prop (`env_*` world / `prop_*` vfx) | ______ | ______ | ______ | ______ |
| VFX (`vfx_*`) | ______ | ______ | ______ | — |

## Audio & Captions

| Hook | Value |
|---|---|
| SFX cue | type `word / scene / scene_end / local` · file `______.wav` · gain `______ dB` · slug/word/occ/offset/scene/local_t = ______ |
| Music bed | `______.wav` · gain `______ dB` · `max_dur ______` |
| Stress words / names | `______` |
| Spoken line text | ______ |

## 7-Point Pre-Render Gate

- [ ] **Clean sightlines** — no prop, character, or set piece blocks a face or key action.
- [ ] **Grounded contact** — feet/props sit on `Z = 0` (or intended surface); no floating or sinking.
- [ ] **Silhouette & rim lighting** — characters read clearly against the background; mood matches the beat.
- [ ] **Unobstructed in-world signs/props** — rule-as-interface object is readable and inside frame.
- [ ] **Safe-zone composition** — faces/action inside `x = 120..888`, `y = 288..1248`; captions at `y = 1140`, max width `820`.
- [ ] **Shot variety** — lens/angle/camera move differs from adjacent shot; no stale identical framing.
- [ ] **Consistent beveled assets** — shared packs only; colors sRGB `0..1`; no per-episode pack edits.

## Notes

- Choreography / eyeline / beat intent: ______
- Known risks / fallback: ______
