# Voxel & Godot 4.8 Pipeline (`voxel-godot` branch)

Branch dedicated to the **100% true micro-voxel** workflow using real external editors instead of hand-coded cubes, keeping `main` focused on the original Blender + Three.js pipeline.

## Included Source Assets
- `vox/*.vox` — 7 editable MagicaVoxel v150 / **Goxel 0.15.1** files (`hero_08.vox`, `tree_spruce.vox`, `cottage.vox`, `bridge.vox`, `lantern.vox`, `courtyard.vox`, `save_sign.vox`).
- `bbmodel/hero_08.bbmodel` — editable **Blockbench 5.2.4** model (`978` cubes, `9` groups, embedded base64 palette atlas).
- `voxlib.py`, `gen_hero_08.py`, `gen_world_vox.py` — procedural `.vox` + baked 4-neighbor corner-AO culled mesh generators.
- `build_rigged_glb.py` — **Blender 5.3.1** headless cleanup (`Merge by Distance`, strict `1.0` hard weights across 8 rigid bones, 3 baked actions: `idle_breathe`, `head_turn_look`, `run_cycle`) → `glb/hero_voxel_rigged.glb`.
- `godot48_voxel_scene/` — **Godot 4.8 Forward+ Metal** scene (`SDFGI`, `VolumetricFog`, `SSAO/SSIL`, `ACES`, `DoF`, native `Trail3D`).
- `tools/threejs/{voxel.html,render_voxel.mjs,style_compare.html,render_style_compare.mjs,src/{voxel_core,voxel_scene,style_presets}.mjs}` — earlier Three.js voxel and 6-style comparison prototypes moved off `main`.

## Rebuild Generated Artifacts (Gitignored)
```bash
cd tools/voxel-pipeline
python3 gen_hero_08.py
python3 gen_world_vox.py
blender --background --python build_rigged_glb.py
```

Copy the generated `.glb` and palette `.png` files into `godot48_voxel_scene/assets/`, then install **Godot MCP Toolkit** (`npgamedev/godot-mcp-toolkit` v1.1.2) into `godot48_voxel_scene/addons/godot_mcp_toolkit/` if you want live MCP editor control, and open:
```bash
open -a /Applications/Godot.app --args -e --path tools/voxel-pipeline/godot48_voxel_scene
```

## Verified Baseline (`VOXPIPE-002`, Gemini Helium Medium QA: **PASS**)
- `voxpipe_pipeline_sheet.png`: `9.5/10`
- `voxpipe_08_fixed.png`: `9.0/10`
- `voxpipe_godot48_scene.png`: `9.0/10` (`0.000%` white-clip)
- `voxpipe_godot48_moody.png`: `9.0/10` (`0.000%` white-clip)
- `voxpipe_godot48_hero_turnaround.png`: `8.5/10`
- Blender weld: `7,408 → 1,868` verts (`-74.78%`), `0` non-manifold tears, strict `1.0` weights.
