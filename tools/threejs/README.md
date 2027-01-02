# In This Town — Three.js WebGL2 Real-Time Renderer Prototype

Fast WebGL2 real-time renderer recreating the standardized **In This Town v2** Blender toy-world assets, lighting, PBR materials, animations, and Wonderhop × N.SEKAI overlays from **real `.glb` exports (single source of truth)**.

## Architecture

```
tools/threejs/
├── export_glb.py       # Headless Blender 5.3.1 exporter: assets/blender/*.blend -> /tmp/itt_threejs_env/glb/*.glb
├── serve.mjs           # Tiny Node HTTP static server (serves tools/threejs + /glb + /repo-assets + /vendor/three)
├── index.html          # Interactive browser viewer (OrbitControls, shot switcher, play/pause, scrubber, overlays, FPS)
├── verify_qa.mjs       # Programmatic QA verifier (character mesh counts, hair/accessory presence, projected 2D bboxes, pixel-diff proof, poses, overlay non-overlap, ARENA framing)
├── render_video.mjs    # Headless Chrome (ANGLE Metal) capture driver + real benchmark -> mp4/png + benchmark.json
├── make_sheets.py      # 4x2 contact sheets + Blender-vs-Three.js side-by-side comparison board
└── src/
    ├── scene_core.mjs  # WebGL2 renderer, ACESFilmic, PCFSoftShadowMap 2048, EffectComposer + UnrealBloomPass, GLB loader
    ├── lighting.mjs    # Stylized Sky Dome shader + day/indoor/night/sunset lighting rigs & practical sockets
    ├── characters.mjs  # BouxR6 rig factory, v2 ARCHETYPES palette, PBR tuning, outfit alpha compositing, anime faces
    ├── animations.mjs  # Exact port of POSE_PRESETS, LOOP_ANIMS, ONESHOT_ANIMS, grounding solver, head lag, face cadence
    ├── overlays.mjs    # Canvas2D Wonderhop × N.SEKAI overlays (price_badge, chapter_tag, charge_bar, hit_counter, speedlines, impact_flash, captions, ranking_card)
    ├── shots.mjs       # 3 live sample definitions: family_day, anim_showcase (A1+A2), superpower_nsekai
    └── constants.mjs   # Shared archetype/accessory/overlay design tokens
```

## Prerequisites & One-Time Cache Setup

Dependencies live outside the repo in `/tmp/itt_threejs_env/` (the repo stays clean — no `node_modules` or heavy binary exports committed):

```bash
mkdir -p /tmp/itt_threejs_env/glb && cd /tmp/itt_threejs_env
cat > package.json << 'EOF'
{
  "name": "itt-threejs-env",
  "private": true,
  "type": "module",
  "dependencies": { "three": "^0.174.0", "playwright-core": "^1.51.1" }
}
EOF
npm install --no-audit --no-fund
```

## Run Commands

### 1. Export real v2 `.blend` assets → `.glb` (single source of truth)

```bash
blender --background --python tools/threejs/export_glb.py -- --out /tmp/itt_threejs_env/glb
```

Exports 6 packs (~5.1 MB total, ~2.1 s): `rigs.glb` (BouxR6_Rig + meshes + 8 hairs + 10 accessories), `set_grass_stage.glb`, `set_living_room.glb`, `set_arena.glb`, `world_props.glb` (18 props), `vfx_props.glb` (6 VFX).

### 2. Launch Interactive Browser Viewer

```bash
node tools/threejs/serve.mjs
# open http://127.0.0.1:8787/
```

Controls: Shot switcher (`Family Day`, `Anim Showcase A1+A2`, `N.SEKAI Arena Duel 9:16`), Play/Pause, timeline scrubber, Overlays ON/OFF, Free OrbitControls drag/zoom, live FPS + WebGL2 GPU renderer readout.

### 3. Run Programmatic QA Verification (Before/After Rendering)

```bash
node tools/threejs/verify_qa.mjs
```

Asserts zero unintended white procedural materials, `characterMeshCount > 0` and `frustumCulled=false` on every character mesh, all 8 hairs + 10 accessories attached (multi-primitive Groups included), projected 2D screen bounding boxes inside frame for every character, pixel-diff proof every character/hair/glasses is rasterized, A1 wave/jump + A2 seated pose checks, zero overlay card overlaps across all 120 frames, and ARENA sign framing unobstructed at f86/f108.

### 4. Render Live Samples + Benchmark (Headless Chrome Metal/ANGLE)

```bash
node tools/threejs/render_video.mjs
# outputs to /Users/sid/.gemini/antigravity/brain/b56a8c8b-9b13-4c72-a8ea-ee636f579aa7/threejs-samples/
```

### 5. Build Contact Sheets & Blender-vs-Three.js Comparison Board

```bash
/Users/sid/Documents/proj/robux/.venv/bin/python tools/threejs/make_sheets.py
```
