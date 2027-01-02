#!/usr/bin/env python3
"""Generate <work>/threejs/audio_schedule.json from episode.json, plan.json, and words.json.

Reuses assemble.py timeline and SFX resolution math.
Usage: .venv/bin/python tools/gen_3js_audio.py [--work episodes/02-<slug>]
"""
import argparse, importlib.util, json, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import ROOT, resolve_work, load_episode

spec = importlib.util.spec_from_file_location("assemble", ROOT / "tools/assemble.py")
asm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(asm)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    fps = int(cfg.get("fps", 30))
    seg2scene = cfg.get("threejs_seg2scene", {})
    if not seg2scene:
        raise SystemExit("No 'threejs_seg2scene' mapping defined in episode.json")

    plan = json.loads((work / "plan.json").read_text())
    words = json.loads((work / "audio/words.json").read_text())
    actual, _ = asm.seg_frame_counts(work, plan, fps)
    seg_out, line_out, _ = asm.out_timeline(plan, actual, fps)
    seg_by_id = {s["id"]: s for s in plan["scenes"]}

    origin = {}
    for sid3, seg in ((seg2scene[s["id"]], s) for s in plan["scenes"] if s["id"] in seg2scene):
        origin[sid3] = min(origin.get(sid3, 1e9), seg["l0"])

    def to_local(seg_id, out_t):
        seg = seg_by_id[seg_id]
        return seg["l0"] + (out_t - seg_out[seg_id][0]) - origin[seg2scene[seg_id]]

    def seg_of_out(t):
        for sid, (o, d) in seg_out.items():
            if o - 0.01 <= t <= o + d + 0.01:
                return sid
        return None

    sched = {sid: {"cues": []} for sid in set(seg2scene.values())}

    for slug, ln in plan["lines"].items():
        scene = seg2scene.get(ln["scene"])
        if not scene:
            continue
        sched[scene]["cues"].append({
            "type": "line", "file": f"lines/{slug}.mp3",
            "at": round(to_local(ln["scene"], line_out[slug]), 3), "vol": 1.0,
        })

    for b in cfg.get("beds", []):
        sid, fname, gdb, max_dur = b["scene"], b["file"], b["gain_db"], b.get("max_dur")
        scene = seg2scene.get(sid)
        if not scene or sid not in seg_out:
            continue
        base = fname.replace(".wav", ".mp3")
        offset = round(seg_by_id[sid]["g0"], 3) if fname in ("bed_numbers.wav", "bed_piano_soft.wav") else 0.0
        sched[scene]["cues"].append({
            "type": "bed", "file": f"beds/{base}",
            "at": round(to_local(sid, seg_out[sid][0]), 3),
            "vol": round(min(1.0, 10 ** (gdb / 20.0)), 3),
            "offset": offset, "loop": fname in ("bed_numbers.wav", "bed_piano_soft.wav"),
            "dur": max_dur,
        })

    for t, fname, gdb in asm.resolve_sfx_cues(cfg, plan, words, seg_out, line_out):
        sid = seg_of_out(t)
        scene = seg2scene.get(sid) if sid else None
        if not scene:
            continue
        sched[scene]["cues"].append({
            "type": "sfx", "file": f"sfx/{fname}",
            "at": round(to_local(sid, t), 3),
            "vol": round(min(1.0, 10 ** (gdb / 20.0)), 3),
        })

    for sid in sched:
        sched[sid]["cues"].sort(key=lambda c: c["at"])
    out = work / "threejs/audio_schedule.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"scenes": sched}, indent=1))
    print("WROTE", out)
    for sid, s in sched.items():
        print(f"  {sid:10s} {len(s['cues'])} cues")


if __name__ == "__main__":
    main()
