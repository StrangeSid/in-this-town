#!/usr/bin/env python3
"""Build a place in Studio (Edit), pose frame(t) per shot, capture stills, make contact sheet.

Reads place builders and shot lists from <work>/episode.json ("places").
Optionally calls StudioMCP save_place after build (--save).

Usage:
  .venv/bin/python tools/stills.py [--work episodes/02-<slug>] [place1] [shot-label ...] [--save]
"""
import argparse, base64, json, pathlib, subprocess, sys, time
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import ROOT, resolve_work, load_episode, resolve_place_file
from studio_client import StudioMCP


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    ap.add_argument("--save", action="store_true", help="Call StudioMCP save_place after build")
    ap.add_argument("place", nargs="?", default="place1", help="Place key from episode.json")
    ap.add_argument("labels", nargs="*", help="Optional shot labels to capture")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    places = cfg["places"]
    if args.place not in places:
        raise SystemExit(f"Unknown place '{args.place}'. Available: {sorted(places.keys())}")
    pcfg = places[args.place]
    shots = [s for s in pcfg["shots"] if not args.labels or s[0] in args.labels]
    out_dir = work / "stills" / args.place
    out_dir.mkdir(parents=True, exist_ok=True)

    try:
        subprocess.run(["osascript", "-e", 'tell application "/Applications/RobloxStudio.app" to activate'], capture_output=True, timeout=15)
    except Exception as e:
        print("activate skipped (non-fatal):", str(e)[:120], flush=True)
    time.sleep(2)

    with StudioMCP() as c:
        studio = c.wait_studio(timeout=30)
        sid = studio["id"]
        print("STUDIO:", studio.get("name"), sid, "PLACE:", args.place, flush=True)

        def luau(code, timeout=300):
            return c.call("execute_luau", {"studio_id": sid, "datamodel_type": "Edit", "code": code, "timeout": timeout})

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
            print(path.name, "->", luau(code)[:120], flush=True)

        print("BUILD ->", luau("return require(game.ServerStorage.RobuxPlace).build()"), flush=True)
        time.sleep(1)
        if args.save:
            try:
                print("SAVE ->", c.call("save_place", {"studio_id": sid, "note": f"robux stills {args.place}"}), flush=True)
            except Exception as e:
                print("SAVE skipped (save once manually in Studio first):", str(e)[:200], flush=True)

        for label, t, cam, look, fov in shots:
            print(f"SHOT {label} t={t} ...", flush=True)
            try:
                luau(f"return require(game.ServerStorage.RobuxPlace).frame({t})")
                luau(f"workspace.CurrentCamera.FieldOfView = {fov}")
            except Exception as e:
                print("  FRAME ERR:", str(e)[:400], flush=True)
                continue
            time.sleep(0.4)
            path = out_dir / f"{label}.jpg"
            ok = False
            for attempt in range(5):
                try:
                    res = c.call_raw("screen_capture", {
                        "studio_id": sid, "datamodel_type": "Edit",
                        "capture_id": f"{args.place}_{label}_{attempt}",
                        "camera_position": cam, "look_at_position": look,
                    })
                    for item in res.get("content", []):
                        if item.get("type") == "image" and item.get("data"):
                            path.write_bytes(base64.b64decode(item["data"]))
                            ok = True
                            break
                    if ok:
                        break
                    print("  capture no image data:", json.dumps(res)[:200], flush=True)
                except Exception as e:
                    print("  capture attempt", attempt, "err:", str(e)[:200], flush=True)
                time.sleep(1)
            print("  saved", path, path.stat().st_size if path.exists() else "FAILED", flush=True)

        try:
            luau("workspace.CurrentCamera.FieldOfView = 70; workspace.CurrentCamera.CameraType = Enum.CameraType.Fixed")
        except Exception:
            pass

    from PIL import Image, ImageDraw
    crops = []
    for label, *_ in shots:
        p = out_dir / f"{label}.jpg"
        if not p.exists():
            continue
        im = Image.open(p).convert("RGB")
        w, h = im.size
        cw = int(h * 9 / 16)
        x0 = max(0, (w - cw) // 2)
        crops.append((label, im.crop((x0, 0, x0 + cw, h)).resize((270, 480))))
    if crops:
        cols = 4
        rows = (len(crops) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 270, rows * 508), (30, 30, 36))
        d = ImageDraw.Draw(sheet)
        for i, (label, crop) in enumerate(crops):
            x, y = (i % cols) * 270, (i // cols) * 508
            sheet.paste(crop, (x, y))
            d.text((x + 6, y + 484), label, fill=(255, 255, 255))
        sheet_path = work / "stills" / f"{args.place}_sheet.png"
        sheet.save(sheet_path)
        print("SHEET:", sheet_path, flush=True)


if __name__ == "__main__":
    main()
