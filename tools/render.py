#!/usr/bin/env python3
"""Render frames by global index (30fps) from <work>/plan.json and <work>/episode.json.

Per place in episode.json: inject RobuxLib + place builder, build(), then for each
segment of that place: frame(localT) + camera station interpolation + screen_capture.
Existing frames >1KB are skipped (resumable).

Usage: .venv/bin/python tools/render.py [--work episodes/02-<slug>] [--scenes S1,S2] [--fps 30]
"""
import argparse, base64, json, math, pathlib, subprocess, sys, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import ROOT, resolve_work, load_episode, resolve_place_file
from studio_client import StudioMCP


def smooth(u: float) -> float:
    return u * u * (3 - 2 * u)


def cam_at(cams: dict, scene_id: str, u: float):
    sts = cams[scene_id]
    if u <= sts[0][0]:
        return sts[0][1], sts[0][2], sts[0][3]
    if u >= sts[-1][0]:
        return sts[-1][1], sts[-1][2], sts[-1][3]
    for a, b in zip(sts, sts[1:]):
        if a[0] <= u <= b[0]:
            v = smooth((u - a[0]) / max(1e-6, b[0] - a[0]))
            cam = [a[1][i] + (b[1][i] - a[1][i]) * v for i in range(3)]
            look = [a[2][i] + (b[2][i] - a[2][i]) * v for i in range(3)]
            fov = a[3] + (b[3] - a[3]) * v
            return cam, look, fov
    return sts[-1][1], sts[-1][2], sts[-1][3]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    ap.add_argument("--scenes", default="", help="Comma-separated scene IDs to render")
    ap.add_argument("--fps", type=int, default=None, help="Frame rate (default: episode.json fps or 30)")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    fps = args.fps or int(cfg.get("fps", 30))
    frames_dir = work / "frames"
    frames_dir.mkdir(exist_ok=True)

    want = {s.strip() for s in args.scenes.split(",") if s.strip()}
    plan = json.loads((work / "plan.json").read_text())
    places = cfg["places"]
    cams = cfg["cams"]
    fill_scenes = set(cfg.get("fill_scenes", []))

    try:
        subprocess.run(["osascript", "-e", 'tell application "/Applications/RobloxStudio.app" to activate'], capture_output=True, timeout=15)
    except Exception as e:
        print("activate skipped (non-fatal):", str(e)[:120], flush=True)
    time.sleep(2)

    t_start = time.time()
    done = skipped = 0
    with StudioMCP() as c:
        studio = c.wait_studio(timeout=30)
        sid = studio["id"]
        print("STUDIO:", studio.get("name"), sid, flush=True)

        def luau(code, timeout=300):
            return c.call("execute_luau", {"studio_id": sid, "datamodel_type": "Edit", "code": code, "timeout": timeout})

        for place, pcfg in places.items():
            segs = [s for s in plan["scenes"] if s["place"] == place and (not want or s["id"] in want)]
            if not segs:
                continue
            place_path = resolve_place_file(work, pcfg["file"])
            for name, path in (("RobuxLib", ROOT / "tools/luau/robux_lib.lua"), ("RobuxPlace", place_path)):
                content = path.read_text()
                assert "]==]" not in content, f"long-bracket clash in {path}"
                code = (
                    f'local old = game.ServerStorage:FindFirstChild("{name}")\n'
                    f'if old then old:Destroy() end\n'
                    f'local m = Instance.new("ModuleScript")\n'
                    f'm.Name = "{name}"\n'
                    f'm.Source = [==[{content}]==]\n'
                    f'm.Parent = game.ServerStorage\n'
                    f'return "stored {name}"'
                )
                luau(code)
            print(f"[{place}] BUILD ->", luau("return require(game.ServerStorage.RobuxPlace).build()"), flush=True)
            if any(s["id"] in fill_scenes for s in segs):
                luau(
                    'local o = workspace:FindFirstChild("RobuxFill"); if o then o:Destroy() end; '
                    'local p = Instance.new("Part"); p.Name = "RobuxFill"; p.Size = Vector3.new(0.4, 0.4, 0.4); '
                    'p.Transparency = 1; p.CanCollide = false; p.Anchored = true; p.Parent = workspace; '
                    'local l = Instance.new("PointLight"); l.Color = Color3.fromRGB(220, 228, 255); '
                    'l.Range = 16; l.Brightness = 0.75; l.Shadows = false; l.Parent = p; return "fill ok"'
                )
                print(f"[{place}] fill light created", flush=True)
            time.sleep(1)

            for seg in segs:
                i0 = math.floor(seg["g0"] * fps)
                i1 = math.ceil(seg["g1"] * fps)
                dur = seg["g1"] - seg["g0"]
                print(f"[{seg['id']}] frames {i0}..{i1} ({i1 - i0 + 1} frames)", flush=True)
                for idx in range(i0, i1 + 1):
                    tG = idx / fps
                    if tG < seg["g0"] - 1e-6 or tG > seg["g1"] + 1e-6:
                        continue
                    path = frames_dir / f"{idx:06d}.jpg"
                    if path.exists() and path.stat().st_size > 1000:
                        skipped += 1
                        continue
                    localT = seg["l0"] + (tG - seg["g0"])
                    u = (tG - seg["g0"]) / dur if dur > 0 else 0.0
                    cam, look, fov = cam_at(cams, seg["id"], u)
                    try:
                        chunk = (
                            f'local r = require(game.ServerStorage.RobuxPlace).frame({localT:.3f}); '
                            f'workspace.CurrentCamera.FieldOfView = {fov:.1f}; '
                        )
                        if seg["id"] in fill_scenes:
                            chunk += (
                                f'workspace.RobuxFill.CFrame = CFrame.lookAt('
                                f'Vector3.new({cam[0]}, {cam[1]}, {cam[2]}), '
                                f'Vector3.new({look[0]}, {look[1]}, {look[2]})) * CFrame.new(0, 0, -4); '
                            )
                        chunk += "return r"
                        luau(chunk)
                    except Exception as e:
                        print(f"  idx {idx} FRAME ERR: {str(e)[:200]}", flush=True)
                        continue
                    ok = False
                    for attempt in range(3):
                        try:
                            res = c.call_raw("screen_capture", {
                                "studio_id": sid, "datamodel_type": "Edit",
                                "capture_id": f"r{idx}_{attempt}",
                                "camera_position": cam, "look_at_position": look,
                            })
                            for item in res.get("content", []):
                                if item.get("type") == "image" and item.get("data"):
                                    path.write_bytes(base64.b64decode(item["data"]))
                                    ok = True
                                    break
                        except Exception as e:
                            print(f"  idx {idx} cap err: {str(e)[:150]}", flush=True)
                        if ok:
                            break
                        time.sleep(0.8)
                    if not ok:
                        print(f"  idx {idx} CAPTURE FAILED", flush=True)
                        continue
                    done += 1
                    if done % 30 == 0:
                        el = time.time() - t_start
                        print(f"  ...{done} rendered, {el:.0f}s elapsed ({done/el:.2f} fps)", flush=True)
            try:
                luau("workspace.CurrentCamera.FieldOfView = 70; workspace.CurrentCamera.CameraType = Enum.CameraType.Fixed")
            except Exception:
                pass
    print(f"DONE rendered={done} skipped={skipped} elapsed={time.time()-t_start:.0f}s", flush=True)


if __name__ == "__main__":
    main()
