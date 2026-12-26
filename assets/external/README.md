# External assets — README

Registry: `sources.json` (verified 2026-12-26) · Guide: `../docs/external-assets-catalog.md` is one level up from `assets/` — full path: `docs/external-assets-catalog.md` at repo root.
Browse without opening files:

```bash
python3 scripts/list_external_assets.py --list
python3 scripts/list_external_assets.py --category animations --animated
python3 scripts/list_external_assets.py --license CC0 --commit-safe
python3 scripts/list_external_assets.py --compatible-with retarget_to_7_bone --json
python3 scripts/list_external_assets.py --list --check-urls   # HEAD probe, skips gated gracefully
```

## Fetch legally (by license class)
- **CC0** (Quaternius, KayKit, Kenney, Poly Haven, ambientCG): download from the registry URL; no attribution required. Commit-safe. Still avoid committing huge packs wholesale (see below).
- **MIT / CC-BY** (GitHub reference repos, viewgum skill): keep the LICENSE (and attribution for CC-BY) with any copied text/code.
- **Proprietary-Free-NoRedist / Mixed** (Mixamo, Rokoko, CMU raw, Bandai Namco, Sketchfab, Poly Pizza, Freesound, OpenGameArt, BlenderKit, Blender Studio bulk): **setup-time/manual fetch only**. Download locally with your own account, keep out of git (see `.gitignore` note), ship only finished renders. Retargeting/baking in Blender does **not** make Mixamo/Rokoko files redistributable.
- Gated sites (login/CAPTCHA/Cloudflare/403): listed in `sources.json` → `gated_sources`. Do not bypass. Use the noted mirror (e.g. Kenney via itch.io) or skip.

## Verify before committing anything
1. Re-open the source page and confirm the license for *that pack/asset* (per-asset sites: Sketchfab, Poly Pizza, OpenGameArt, Freesound, BlenderKit).
2. For KayKit GitHub mirrors, read the repo `LICENSE` file (Adventurers verified CC0; re-check siblings).
3. For `town-story-engine` SFX, follow its `assets/sfx/LICENSES.md`: Kenney families = CC0 (commit-safe); BigSoundBank families = royalty-free, do not commit/resell raw.
4. Record superseding terms in `sources.json` (license + notes) if you find a discrepancy.

## Where approved assets go
| Kind | Destination |
|---|---|
| Drop-in hair meshes (`.obj/.fbx/.glb`, named by catalog hair id) | `assets/blender/hair/<hair_style>` — auto-detected by `render_blender.py` |
| Large downloaded packs / setup-time-only files | `assets/external/packs/<source-id>/` — **gitignored** (add to `.gitignore` if absent; never commit Mixamo/Rokoko/CMU/Bandai files anywhere) |
| Small CC0 props/buildings you intend to ship | append into `assets/blender/world.blend` (`NatureLibrary`/`BuildingLibrary`/`PropLibrary`) as `env_*`, or `assets/blender/vfx.blend` as `vfx_*`; register names in `assets/catalog.json` |
| Converted character motions | Euler pose dicts in `tools/blender/animations.py` (`LOOP_ANIMS`/`ONESHOT_ANIMS`) + mirrored entry in `assets/catalog.json` `animations`; see retarget guide in `docs/external-assets-catalog.md` |
| SFX/music (verified license) | episode audio dirs; names must match `assets/catalog.json` `sfx`/`beds` |
| HDRIs/PBR | keep 1k-2k in-repo if committed; full-res stays in `assets/external/packs/` |

## Hygiene
- No absolute local paths in repo files; registry URLs only.
- After adding many files run: `python3 -m json.tool assets/external/sources.json` and `python3 scripts/list_external_assets.py --list`.
- Remove `__pycache__`/`.DS_Store` before committing (both are gitignored, but keep the tree clean).
