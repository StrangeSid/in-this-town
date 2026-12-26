# External Assets Catalog — In This Town

Verified 2026-12-26 via `search_web`, `curl` HEAD checks, GitHub API, and read-only
inspection of the local `town-story-engine` copy. Machine-readable registry:
[`assets/external/sources.json`](../assets/external/sources.json) ·
CLI: [`scripts/list_external_assets.py`](../scripts/list_external_assets.py) ·
How-to: [`assets/external/README.md`](../assets/external/README.md)

> Rule: only URLs/licenses/counts that were actually verified are listed.
> Gated/login/CAPTCHA/Cloudflare sources are recorded in the Gated table and
> must **never** be bypassed.

## CC0
Permissive. Commit-safe if size permits.

## MIT / CC-BY
Commit-safe with license notice (+ attribution for CC-BY).

## Proprietary-Free-NoRedist / Mixed
Setup-time/manual fetch only. **Never commit raw files.**
Mixamo and Rokoko: use inside finished renders only — redistributing raw or
retargeted/baked FBX/blend files is prohibited even after Blender retargeting.
CMU mocap: free for products, but do not resell/redistribute the dataset itself.
Bandai Namco dataset: treat as non-commercial reference until its in-repo terms are confirmed.
Sketchfab / Poly Pizza / OpenGameArt / Freesound / BlenderKit: license is
**per asset** — commit_safe=false until that asset's own license is recorded.

### commit_safe=false (setup-time fetch only)
`mixamo`, `rokoko-free-mocap`, `cmu-graphics-lab-mocap`, `bandai-namco-motion-dataset`,
`sketchfab-cc0-downloadable`, `poly-pizza`, `freesound-cc0`, `opengameart-cc0-audio`,
`opengameart-cc0-music`, `town-story-engine-sfx` (only its Kenney-CC0 subset is commit-safe),
`blender-studio-open-movies`, `blenderkit-free`.

## Summary by category (36 sources, 24 commit-safe, 15 animated)

| Category | Count | IDs |
|---|---|---|
| animations | 7 | quaternius-universal-animation-library, quaternius-universal-animation-library-2, kaykit-character-animations, mixamo, cmu-graphics-lab-mocap, bandai-namco-motion-dataset, rokoko-free-mocap |
| characters | 5 | quaternius-ultimate-animated-character-pack, kaykit-character-pack-adventurers, kaykit-character-pack-skeletons, kenney-animated-characters, sketchfab-cc0-downloadable |
| environments | 6 | quaternius-stylized-nature, quaternius-medieval-village, kenney-city-kit, kenney-nature-kit, kaykit-city-builder-bits, kaykit-dungeon-remastered |
| props | 3 | poly-pizza, kenney-furniture-kit, kaykit-furniture-bits |
| textures_hdri | 3 | poly-haven, ambientcg, blenderkit-free |
| audio_sfx | 4 | kenney-audio, town-story-engine-sfx, freesound-cc0, opengameart-cc0-audio |
| audio_music | 1 | opengameart-cc0-music |
| reference_repo | 7 | cocajola-town-story-engine, viewgum-in-this-town-story-skill, lasenu-roblox-in-this-town, stupi9-snx-style-skills, vladgermanyuk-in-this-town-3d, harishisonline-rblx-animates-skill, blender-studio-open-movies |

| ID | Cat | License | Animated | Commit-safe | Blender 5 | BouxR6 fit |
|---|---|---|---|---|---|---|
| quaternius-universal-animation-library | animations | CC0 | yes | yes | direct_import | retarget_to_7_bone |
| quaternius-universal-animation-library-2 | animations | CC0 | yes | yes | direct_import | retarget_to_7_bone |
| kaykit-character-animations | animations | CC0 | yes | yes | direct_import | retarget_to_7_bone |
| mixamo | animations | Proprietary-Free-NoRedist | yes | **no** | direct_import | retarget_to_7_bone |
| cmu-graphics-lab-mocap | animations | Mixed | yes | **no** | retarget_required | retarget_to_7_bone |
| bandai-namco-motion-dataset | animations | Mixed | yes | **no** | retarget_required | reference_only |
| rokoko-free-mocap | animations | Proprietary-Free-NoRedist | yes | **no** | direct_import | retarget_to_7_bone |
| quaternius-ultimate-animated-character-pack | characters | CC0 | yes | yes | direct_import | retarget_to_7_bone |
| kaykit-character-pack-adventurers | characters | CC0 | yes | yes | direct_import | retarget_to_7_bone |
| kaykit-character-pack-skeletons | characters | CC0 | yes | yes | direct_import | retarget_to_7_bone |
| kenney-animated-characters | characters | CC0 | yes | yes | direct_import | retarget_to_7_bone |
| sketchfab-cc0-downloadable | characters | Mixed | yes | **no** | direct_import | kitbash_prop |
| quaternius-stylized-nature | environments | CC0 | no | yes | direct_import | kitbash_prop |
| quaternius-medieval-village | environments | CC0 | no | yes | direct_import | kitbash_prop |
| kenney-city-kit | environments | CC0 | no | yes | direct_import | kitbash_prop |
| kenney-nature-kit | environments | CC0 | no | yes | direct_import | kitbash_prop |
| kaykit-city-builder-bits | environments | CC0 | no | yes | direct_import | kitbash_prop |
| kaykit-dungeon-remastered | environments | CC0 | no | yes | direct_import | kitbash_prop |
| poly-pizza | props | Mixed | no* | **no** | direct_import | kitbash_prop |
| kenney-furniture-kit | props | CC0 | no | yes | direct_import | kitbash_prop |
| kaykit-furniture-bits | props | CC0 | no | yes | direct_import | kitbash_prop |
| poly-haven | textures_hdri | CC0 | no | yes | direct_import | workflow |
| ambientcg | textures_hdri | CC0 | no | yes | direct_import | workflow |
| blenderkit-free | textures_hdri | Mixed | yes* | **no** | direct_import | kitbash_prop |
| kenney-audio | audio_sfx | CC0 | no | yes | reference_only | audio |
| town-story-engine-sfx | audio_sfx | Mixed | no | **no** (Kenney subset yes) | reference_only | audio |
| freesound-cc0 | audio_sfx | Mixed | no | **no** | reference_only | audio |
| opengameart-cc0-audio | audio_sfx | Mixed | no | **no** | reference_only | audio |
| opengameart-cc0-music | audio_music | Mixed | no | **no** | reference_only | audio |
| cocajola-town-story-engine | reference_repo | MIT | yes | yes | reference_only | workflow |
| viewgum-in-this-town-story-skill | reference_repo | CC-BY-4.0 | no | yes | reference_only | workflow |
| lasenu-roblox-in-this-town | reference_repo | MIT | no | yes | reference_only | workflow |
| stupi9-snx-style-skills | reference_repo | MIT | no | yes | reference_only | workflow |
| vladgermanyuk-in-this-town-3d | reference_repo | MIT | no | yes | reference_only | workflow |
| harishisonline-rblx-animates-skill | reference_repo | MIT | no | yes | reference_only | workflow |
| blender-studio-open-movies | reference_repo | CC-BY-4.0 | yes | **no** | reference_only | workflow |

\* per-asset: Poly Pizza/BlenderKit animated items exist but are not the default.

## BouxR6 (7-bone) vs humanoid retargeting

Local contract (from `assets/catalog.json`, `tools/blender/animations.py`,
`tools/blender/render_blender.py`): bones `Root, Torso, Head, Arm.L, Arm.R,
Leg.L, Leg.R`; XYZ Euler **degrees**; optional `root_z`; loops as
`LOOP_ANIMS[name]=(period_frames, [(phase, pose_dict, z), ...])`, oneshots as
`ONESHOT_ANIMS[name]=[(t, pose_dict, z), ...]`; applied via
`apply_animation(arm, name, f_start, f_end, speed)` from `episode.json`
`anim` fields. There are no elbow/knee/shoulder/hip subdivisions to map to.

### Exact Blender 5.x conversion (FBX/GLB/BVH → animations.py)
1. Import clip (File > Import > FBX/glTF, or BVH) at scene fps 30; note source fps and resample keys to 30 if needed.
2. Add the BouxR6 armature (`assets/blender/rigs.blend`, `BouxR6_Armature`) at origin, T-pose aligned.
3. Add a bone mapping only for the 7 bones — humanoid map:
   `Hips/Root→Root`, `Spine/Chest→Torso`, `Head→Head`,
   `LeftArm/UpperArm.L→Arm.L`, `RightArm/UpperArm.R→Arm.R`,
   `LeftLeg/Thigh.L→Leg.L`, `RightLeg/Thigh.R→Leg.R`.
   Ignore clavicles, forearms/hands, shins/feet, fingers, facial bones.
   With a single arm/leg bone there is no IK chain to solve: copy the
   **upper-limb world rotation** (shoulder/hip) and pelvis/spine/head
   rotations, then convert each pose bone's local matrix to XYZ Euler degrees
   (`pose_bone.rotation_euler`, mode `XYZ`) and drop it if rotation_mode differs.
4. Sample at the loop period (e.g. walk 24f, idle 48f at 30fps): pick 2-5 representative phases (`0.0, 0.25, 0.5, 0.75, 1.0`), record `{bone: (x,y,z) degrees}` plus `root_z` = Root location.y offset (Root local Y is world +Z in this rig; see `_kf_root_z`).
5. Add the entry to `LOOP_ANIMS`/`ONESHOT_ANIMS` in `tools/blender/animations.py`, mirror the name/period in `assets/catalog.json` `animations`, and set `"anim": "<name>"` (+ `anim_speed`, `talking`) in `episode.json`.
6. Smoke-test: render stills (`render_blender.py --stills-only`) for the pose extremes; check feet slide, arm-through-torso, and head pitch sign (X+ = forward fold in existing poses, e.g. `bow` Torso 46).

Quicker alternative for crowd/background and props: spawn the GLB/FBX
character/prop as-is next to BouxR6 cast (no retarget) — but main cast and
close-ups stay BouxR6 so archetype colors/hair/accessories keep working.

License guardrail: steps 1-6 applied to **Mixamo/Rokoko** clips produce a
derivative animation file — renders may ship, the baked `.blend`/FBX/FBX-action
must stay local and out of git. CC0 sources (Quaternius/KayKit/Kenney) have no such restriction.

## Top 10 highest-ROI packs to pull first (in order)
1. **Quaternius Universal Animation Library (+2)** — CC0 humanoid clips; mine to BouxR6 Euler poses.
2. **Kenney Animated Characters** — blocky CC0 rigs closest in proportion to BouxR6; crowd + motion reference.
3. **KayKit Character Animations + Adventurers (GitHub mirror)** — CC0 stylized actions/weapons.
4. **Kenney City Kit + Nature Kit** — town street sets in one CC0 pull.
5. **Quaternius Medieval Village + Stylized Nature** — interiors/exteriors and greenery for `world.blend`/`sets.blend`.
6. **Poly Haven HDRIs (1k-2k)** — instant day/sunset/night lighting upgrades.
7. **ambientCG PBR (1k-2k)** — ground/road/wall materials.
8. **Kenney Audio + Kenney-subset of town-story-engine SFX** — CC0 cues matching catalog `sfx` names.
9. **CocajolaOffical/town-story-engine (MIT)** — pipeline reference (staging/camera/SFX cueing/moves); port ideas, keep BouxR6.
10. **laSenu/roblox-in-this-town + Stupi9/snx-style-skills (MIT)** — pitfall/camera/style QA checklists.

## Gated / Login-Required / Skipped Sources

| URL | Why skipped | Action |
|---|---|---|
| https://kenney.nl | HTTP 403 to curl HEAD | use https://kenney.itch.io mirror |
| https://mixamo.com | Adobe login; no raw redistribution | local renders only, never commit |
| https://mocap.cs.cmu.edu | HEAD 000; dataset must not be resold | maintained BVH mirror, keep out of git |
| https://freesound.org (downloads) | login required even for CC0 | manual fetch, per-file license record |
| https://www.blenderkit.com | free account via add-on required | manual setup-time only |
| https://sketchfab.com (downloads) | account; per-uploader license | manual per-asset check |
| https://www.rokoko.com (Studio) | account; no raw redistribution | local use only |
| https://kaylousberg.itch.io/kaykit-character-pack-adventurers | HTTP 404 (stale slug) | GitHub mirror KayKit-Character-Pack-Adventurers-1.0 |
| https://studio.blender.org (bulk) | paid subscription for bulk files (CC-BY content) | selective/manual with attribution |

Never bypass any of the above with scripts, browser automation, or cached URLs.

## Per-source notes
Full highlights, compatibility notes, and `recommended_use` per source live in
`assets/external/sources.json` (query with `scripts/list_external_assets.py`).
Priority warnings embedded there: Mixamo/Rokoko no-redistribution, CMU
no-resale, Bandai Namco non-commercial-until-confirmed, per-asset licenses on
Sketchfab/Poly Pizza/OpenGameArt/Freesound/BlenderKit, and the
`town-story-engine` SFX split (Kenney CC0 families commit-safe; BigSoundBank
families royalty-free/no-raw-resale — see its `assets/sfx/LICENSES.md`).
