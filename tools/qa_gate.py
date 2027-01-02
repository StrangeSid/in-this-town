#!/usr/bin/env python3
"""Automated QA gate runner (G1, G2, G4, G5, G6) for a robux episode.

Writes evidence under <work>/qa/ and prints a concise PASS/FAIL summary table.

Usage:
  .venv/bin/python tools/qa_gate.py --work episodes/01-mini-tear-tax --gates G2,G5,G6
  .venv/bin/python tools/qa_gate.py --work episodes/02-<slug> --gates G1,G2,G4,G5,G6
"""
import argparse, json, math, pathlib, re, subprocess, sys
from PIL import Image, ImageDraw

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import resolve_work, load_episode


def norm_words(text: str):
    return re.findall(r"[A-Za-z0-9']+", text)


def gate_g1(work: pathlib.Path) -> tuple[bool, str]:
    txt_files = sorted((work / "audio/lines_txt").glob("*.txt"))
    if not txt_files:
        return False, "No audio/lines_txt/*.txt found"
    total_words = sum(len(norm_words(f.read_text())) for f in txt_files)
    est_s = total_words / 4.4
    ok = total_words <= 400 and est_s <= 90.9
    msg = f"{len(txt_files)} lines, {total_words} words, est {est_s:.1f}s @264wpm (gate <=400w / <=90s)"
    (work / "qa/G1_script.txt").write_text(msg + "\n")
    return ok, msg


def gate_g2(work: pathlib.Path) -> tuple[bool, str]:
    wpath = work / "audio/words.json"
    if not wpath.exists():
        return False, "Missing audio/words.json"
    words = json.loads(wpath.read_text())
    rows = ["slug\tdur_s\twords\twpm\tsim\tmax_gap_s"]
    tot_w, tot_d = 0, 0.0
    gap_fails, sim_flags = [], []
    for slug, m in words.items():
        sw = len(norm_words(m["script"]))
        d = float(m["duration"])
        ws = m["words"]
        wpm = (sw / d * 60.0) if d > 0 else 0.0
        mg = max((b["start"] - a["end"] for a, b in zip(ws, ws[1:])), default=0.0)
        tot_w += sw
        tot_d += d
        if mg >= 0.80:
            gap_fails.append(f"{slug}:{mg:.2f}s")
        if float(m.get("similarity", 1.0)) < 0.85:
            sim_flags.append(f"{slug}:{m['similarity']:.2f}")
        rows.append(f"{slug}\t{d:.2f}\t{sw}\t{wpm:.1f}\t{m.get('similarity',1.0):.2f}\t{mg:.2f}")
    (work / "qa/G2_voice.tsv").write_text("\n".join(rows) + "\n")
    avg_wpm = (tot_w / tot_d * 60.0) if tot_d > 0 else 0.0
    ok = (252.0 <= avg_wpm <= 267.0) and not gap_fails
    msg = f"avg_wpm={avg_wpm:.1f} (gate 252-267), gaps>=0.8s={len(gap_fails)}, sim<0.85={len(sim_flags)}"
    return ok, msg


def gate_g4(work: pathlib.Path, cfg: dict) -> tuple[bool, str]:
    plan = json.loads((work / "plan.json").read_text())
    fps = int(cfg.get("fps", 30))
    frames_dir = work / "frames"
    rows = ["scene\tplace\texpected\tactual"]
    missing = []
    for s in plan["scenes"]:
        i0, i1 = math.floor(s["g0"] * fps), math.ceil(s["g1"] * fps)
        idxs = [i for i in range(i0, i1 + 1) if s["g0"] - 1e-6 <= i / fps <= s["g1"] + 1e-6]
        act = sum(1 for i in idxs if (frames_dir / f"{i:06d}.jpg").exists() and (frames_dir / f"{i:06d}.jpg").stat().st_size > 1000)
        rows.append(f"{s['id']}\t{s['place']}\t{len(idxs)}\t{act}")
        if act < len(idxs):
            missing.append(f"{s['id']}:{act}/{len(idxs)}")
    (work / "qa/G4_render_counts.tsv").write_text("\n".join(rows) + "\n")
    ok = len(missing) == 0
    return ok, "all segments complete" if ok else f"shortfalls: {', '.join(missing)}"


def probe_mp4_loudness(mp4: pathlib.Path):
    r = subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-i", str(mp4), "-vn",
         "-af", "loudnorm=I=-14:TP=-1:LRA=4:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    mj = re.search(r"\{\s*\"input_i\".*?\}", r.stderr, re.S)
    return json.loads(mj.group(0)) if mj else None


def gate_g5(work: pathlib.Path, cfg: dict) -> tuple[bool, str]:
    mp4 = work / "renders" / cfg.get("output_name", "final.mp4")
    if not mp4.exists():
        return False, f"Missing {mp4}"
    stats = probe_mp4_loudness(mp4)
    if not stats:
        return False, "Failed to parse loudnorm JSON"
    i_lufs = float(stats["input_i"])
    tp = float(stats["input_tp"])
    lra = float(stats["input_lra"])
    (work / "qa/G5_audio_loudness.txt").write_text(json.dumps(stats, indent=2) + "\n")
    ok = (-14.5 <= i_lufs <= -13.5) and (tp <= -1.0) and (lra <= 4.0)
    return ok, f"MP4 I={i_lufs:.2f} LUFS (gate -14±0.5), TP={tp:.2f} dBTP (<= -1.0), LRA={lra:.2f} LU (<=4.0)"


def gate_g6(work: pathlib.Path, cfg: dict) -> tuple[bool, str]:
    mp4 = work / "renders" / cfg.get("output_name", "final.mp4")
    if not mp4.exists():
        return False, f"Missing {mp4}"
    # Format probe
    pr = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,sample_rate",
         "-of", "json", str(mp4)],
        capture_output=True, text=True, check=True,
    )
    info = json.loads(pr.stdout)
    (work / "qa/G6_probe.txt").write_text(json.dumps(info, indent=2) + "\n")
    v = next((s for s in info["streams"] if s["codec_type"] == "video"), {})
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), {})
    dur = float(info["format"]["duration"])

    # Extract per-line onset frames using plan.json gapless offsets
    plan = json.loads((work / "plan.json").read_text())
    out_dir = work / "qa/G6_line_onsets"
    out_dir.mkdir(parents=True, exist_ok=True)
    # Approximate gapless timeline from plan durations scaled to actual MP4 duration
    seg_out, cursor = {}, 0.0
    for s in plan["scenes"]:
        d = s["g1"] - s["g0"]
        seg_out[s["id"]] = (cursor, d)
        cursor += d
    scale = dur / cursor if cursor > 0 else 1.0

    thumbs = []
    for slug, ln in plan["lines"].items():
        seg = next(s for s in plan["scenes"] if s["id"] == ln["scene"])
        t = max(0.0, min(dur - 0.05, (seg_out[seg["id"]][0] + (ln["g0"] - seg["g0"])) * scale))
        jpg = out_dir / f"{slug}_onset.jpg"
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.3f}", "-i", str(mp4), "-frames:v", "1", "-q:v", "2", str(jpg)],
            check=True,
        )
        if jpg.exists():
            im = Image.open(jpg).convert("RGB").resize((216, 384))
            thumbs.append((f"{slug} @{t:.1f}s", im))

    if thumbs:
        cols = 5
        rows = (len(thumbs) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * 216, rows * 408), (24, 24, 28))
        d = ImageDraw.Draw(sheet)
        for idx, (label, im) in enumerate(thumbs):
            x, y = (idx % cols) * 216, (idx // cols) * 408
            sheet.paste(im, (x, y))
            d.text((x + 6, y + 388), label, fill=(255, 255, 255))
        sheet.save(out_dir / "onsets_sheet.png")

    fmt_ok = (
        v.get("width") == 1080 and v.get("height") == 1920
        and v.get("codec_name") == "h264"
        and v.get("pix_fmt") == "yuv420p"
        and a.get("codec_name") == "aac"
        and str(a.get("sample_rate")) == "48000"
    )
    msg = (
        f"{v.get('width')}x{v.get('height')} {v.get('r_frame_rate')} {v.get('codec_name')}/{v.get('pix_fmt')} "
        f"+ {a.get('codec_name')} {a.get('sample_rate')}Hz, {dur:.2f}s; "
        f"extracted {len(thumbs)} onset frames -> qa/G6_line_onsets/onsets_sheet.png"
    )
    return fmt_ok, msg


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    ap.add_argument("--gates", default="G1,G2,G4,G5,G6", help="Comma-separated gates to run")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    (work / "qa").mkdir(exist_ok=True)
    wanted = [g.strip().upper() for g in args.gates.split(",") if g.strip()]

    runners = {
        "G1": lambda: gate_g1(work),
        "G2": lambda: gate_g2(work),
        "G4": lambda: gate_g4(work, cfg),
        "G5": lambda: gate_g5(work, cfg),
        "G6": lambda: gate_g6(work, cfg),
    }
    any_fail = False
    for g in wanted:
        if g not in runners:
            print(f"{g:3s} SKIP (unknown gate)")
            continue
        ok, msg = runners[g]()
        status = "PASS" if ok else "FAIL"
        if not ok:
            any_fail = True
        print(f"{g:3s} {status:4s}  {msg}")
    raise SystemExit(1 if any_fail else 0)


if __name__ == "__main__":
    main()
