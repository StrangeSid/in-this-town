# Stage 3 (Secondary) — Roblox Studio, RobuxLib & Stills

Legacy/secondary backend for Roblox-native sets. Use Blender (primary) unless an episode specifically needs Studio R6 builds. Related roadmap/context: [`docs/roadmap.md`](../../../docs/roadmap.md).

## Prerequisites & MCP Setup

- **StudioMCP binary**: `/Applications/RobloxStudio.app/Contents/MacOS/StudioMCP`, wrapped by `tools/studio_client.py` (stdio JSON-RPC; `wait_studio()` polls until Studio registers, ~2s after proxy start).
- **Required rig setting**: set `StarterPlayer.AvatarJointUpgrade = Disabled` in Studio so classic R6 Motor6D joints (`Neck`, `Left Shoulder`, `Right Shoulder`, `Left Hip`, `Right Hip`) respond to `pose()`.
- **Face textures**: `tools/make_faces.py` generates **28** `m_`/`f_` expression PNGs (`neutral`, `smile`, `grin`, `laugh`, `cry`, `sad`, `worried`, `angry`, `shocked`, `smirk`, `blink`, `talk_a`, `talk_b`, `talk_c`) into `faces/` in the working directory. It does **not** generate `screen_face.png` (the 3 `screen_*.png` files in `faces/` are legacy reference captures). Copy `m_*.png`/`f_*.png` to:
  `/Applications/RobloxStudio.app/Contents/Resources/content/textures/robuxfaces/`
  (re-copy after Studio updates; referenced in Luau as `rbxasset://textures/robuxfaces/<m|f>_<expr>.png`).
- **Place module storage**: `render.py` and `stills.py` inject `tools/luau/robux_lib.lua` into `ServerStorage.RobuxLib` and the episode place file (`episode.json -> places.<place>.file`, resolved relative to episode work dir first, then repo root) into `ServerStorage.RobuxPlace`.

## `tools/luau/robux_lib.lua` API

Actual exported functions on module `B` (returned by `require(game.ServerStorage.RobuxLib)`):

| API | Signature / behavior |
|---|---|
| `clearAll()` | Destroys `Place1Set..Place5Set`, `Baseplate`, `SpawnLocation`; calls `Terrain:Clear()` under `pcall`. |
| `daylight()` | Bright high-contrast lighting (`ClockTime 13.2`, `Brightness 3.2`, `EditQualityLevel Level21`, `FogEnd 240`), disables foreign post-effects, creates/updates `RobuxCC` ColorCorrection (saturation 0.55, contrast 0.06, brightness 0.02). |
| `part(parent, name, size, cf, color, material)` | Anchored smooth `Part` with size, CFrame, color, optional material. |
| `sign(parent, name, size, cf, text, bg, fg)` | Part + `SurfaceGui` (`LightInfluence = 0`, 80 px/stud) + `TextLabel` (GothamBlack, TextScaled). |
| `neonSign(parent, name, size, cframe, text, color)` | Dark backing board (`28,24,40`) + SurfaceGui + bright colored text. |
| `buildR6(name, colors, female)` | Builds classic R6 `HumanoidDescription` model (`colors.head/torso/larm/rarm/lleg/rleg`), removes default `Animate`, adds `Animator`, snapshots rest `Motor6D.C0` into `B._rest[name]`, sets `Female` attribute. |
| `moveTo(model, x, y, z, yawDeg)` | HRP-exact pivot placement via `desired * hrp.CFrame:Inverse()`. |
| `pose(model, pose)` | Applies degree rotations from table keyed by Motor6D joint (`Neck`, `Left Shoulder`, `Right Shoulder`, `Left Hip`, `Right Hip`) on top of rest `C0`; resets joints not in table. Uses `B.POSES` (`panic`, `point`, `kick`, `film`, `worried`, `akimbo`, `clutch`, `sit`, `clap`, `armsUp`) and `B.walkPose(phase)`. |
| `faceCard(model)` | Hides head decal, welds a `FaceCard` part (`1.25×1.25×0.05`, `Transparency=1`, `CastShadow=false`, `Massless=true`) behind the head, attaches a `SurfaceGui` (`LightInfluence=0`, 400 px/stud) + `ImageLabel`; stores label in `B._faceLabels[model.Name]`, returns it. |
| `setFace(model, file)` | Sets the face label image to `rbxasset://textures/robuxfaces/<file>`. |
| `faceFile(model, base)` | Returns `f_<base>.png` or `m_<base>.png` based on the model's `Female` attribute. |
| `weldBox(model, anchorPart, name, size, offsetCF, color, material)` | Unanchored, shadowless, massless welded box accessory. |
| Accessories | `baconHair(model, color)`, `hairCap(model, color)`, `partyHat(model, color)`, `policeCap(model, color)`, `citizen(name, torso, legs, skin, hairColor, female, hatKind)` (hat kinds: `party`, `cap`, `beanie`, `headphones`, `sunglasses`, `mohawk`, `tophat`, `bald`, `bun`, default hairCap; auto adds faceCard + `grin` face). |
| `addMeter(model)` | Adds `TEAR TAX` SurfaceGui meter on `Torso`; returns `{fill, amt}` (`amt` shows `0 ROBUX` in red). |
| `setMeter(meter, pct)` | Clamps `pct` 0..1, resizes fill, updates label to `floor(pct*10000) .. " ROBUX"`. |

Episode place modules must expose `build()` and `frame(localT)` (used by `render.py` / `stills.py`). Example shape:
```lua
local B = require(game.ServerStorage.RobuxLib)
local P = {}
function P.build() B.clearAll(); B.daylight(); --[[ build sets/characters via B.part/B.buildR6/B.moveTo/B.pose/B.faceCard/B.setFace ]] return "built" end
function P.frame(localT) --[[ pose/move characters for place-local time ]] return "ok" end
return P
```

## Critical Studio Traps

1. **`_G` does not persist** across `execute_luau` calls — always store/re-require modules in `ServerStorage`.
2. **`SpawnLocation` decal** pokes through floor parts near `y = 1.0` — `clearAll()` must destroy `SpawnLocation`.
3. **`Terrain:Clear()`**, never `workspace.Terrain:Destroy()`.
4. **`CastShadow = false`** on face cards, hair, hats, and tear drops — otherwise dark blotches appear on faces.
5. **Welded parts ignore `.CFrame` edits** — toggle `Transparency` (0 ↔ 1) to show/hide props like tears or held items instead of moving them.
6. **Viewport aspect**: `screen_capture` returns ~`1067x949` (~1.12:1). `render.py` captures raw frames and `assemble.py` center-crops/scales to 9:16 (`1080x1920`); frame subjects in the horizontal middle third (`x ≈ 35–65%`) with headroom so crops never clip heads/signs.

## Capturing Stills — `tools/stills.py`

```bash
# Build place1, pose shots, capture stills, contact sheet; optionally StudioMCP save_place
python3 tools/stills.py --work episodes/<NN-slug> place1 --save

# Re-capture specific shot labels only
python3 tools/stills.py --work episodes/<NN-slug> place1 s01_wide s02_close
```

- Reads `episode.json -> places[place]` (`file`, `shots` tuples `[label, t, cam, look, fov]`).
- Writes `<work>/stills/<place>/<label>.jpg` and a 9:16-cropped contact sheet `<work>/stills/<place>_sheet.png`.
- **There is no fake G3 runner**: `tools/qa_gate.py` does not implement G3 (`--gates G3` prints `G3 SKIP (unknown gate)`). Visual still approval is a manual review step.

## Rendering Frames — `tools/render.py`

```bash
python3 tools/render.py --work episodes/<NN-slug> [--scenes S1,S2] [--fps 30]
```

- Resumable: existing `frames/%06d.jpg` files `> 1 KB` are skipped.
- **Scene IDs, not numbers**: `--scenes S1,S2` matches `episode.json -> scenes[].id` / `plan.json` scene IDs (e.g. `S1,S2`), **not** numeric `1,2`.
- `fill_scenes` adds a hidden `RobuxFill` point light tracking camera look positions.

## Related Docs

- Roadmap / backend history: [`docs/roadmap.md`](../../../docs/roadmap.md)
- Asset standard (Blender primary): [`docs/asset-standard.md`](../../../docs/asset-standard.md)
