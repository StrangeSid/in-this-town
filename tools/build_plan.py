#!/usr/bin/env python3
"""Build voice-clock plan (<work>/plan.json) from <work>/episode.json and <work>/audio/words.json.

Lines are trimmed to speech span (first word start .. last word end).
Intra-scene gap 0.22s, inter-scene gap 0.45s, tail +0.30s.

Usage: .venv/bin/python tools/build_plan.py [--work episodes/02-<slug>]
"""
import argparse, json, pathlib, sys

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import resolve_work, load_episode


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    words = json.loads((work / "audio/words.json").read_text())

    cursor = 0.2
    lines = {}
    scenes = []
    local_cursor = {}
    for sc in cfg["scenes"]:
        sid, place, slugs = sc["id"], sc["place"], sc["lines"]
        seg_g0 = None
        seg_g1 = None
        for li, slug in enumerate(slugs):
            w = words[slug]["words"]
            ls, le = w[0]["start"], w[-1]["end"]
            g0 = cursor - ls
            g1 = cursor + (le - ls)
            lines[slug] = {"g0": round(g0, 3), "g1": round(g1, 3), "place": place, "scene": sid}
            if seg_g0 is None:
                seg_g0 = g0
            seg_g1 = g1
            gap = 0.45 if li == len(slugs) - 1 else 0.22
            cursor = g1 + gap
        seg_g1 += 0.3
        lc = local_cursor.get(place, 0.0)
        dur = seg_g1 - seg_g0
        scenes.append({
            "id": sid, "place": place,
            "g0": round(seg_g0, 3), "g1": round(seg_g1, 3),
            "l0": round(lc, 3), "l1": round(lc + dur, 3),
            "lines": slugs,
        })
        local_cursor[place] = lc + dur + 0.5
        cursor = max(cursor, seg_g1 + 0.15)

    total = round(cursor, 3)
    plan = {
        "lines": lines,
        "scenes": scenes,
        "total": total,
        "local_totals": {k: round(v, 3) for k, v in local_cursor.items()},
    }
    out_path = work / "plan.json"
    out_path.write_text(json.dumps(plan, indent=1))
    print(f"{'seg':4s} {'place':8s} {'global':16s} {'local':16s} dur")
    for s in scenes:
        print(f"{s['id']:4s} {s['place']:8s} {s['g0']:6.2f}-{s['g1']:6.2f}   {s['l0']:6.2f}-{s['l1']:6.2f}   {s['g1']-s['g0']:.2f}s")
    print("TOTAL:", total, "s")
    print("LOCAL TOTALS:", plan["local_totals"])
    print("WROTE", out_path)


if __name__ == "__main__":
    main()
