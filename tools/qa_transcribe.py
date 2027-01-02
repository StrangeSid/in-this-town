#!/usr/bin/env python3
"""Generate word-level timings (<work>/audio/words.json) from generated line MP3s.

Uses stable-ts forced alignment against known script text if installed; otherwise falls back
to faster-whisper base.en (CPU int8) word timestamps + difflib transcript QA.

Usage: .venv/bin/python tools/qa_transcribe.py [--work episodes/02-<slug>]
"""
import argparse, difflib, json, pathlib, re, subprocess, sys
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import resolve_work


def norm(s: str):
    return re.findall(r"[a-z0-9']+", s.lower())


def dur(path: pathlib.Path) -> float:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True,
    )
    try:
        return float(r.stdout.strip())
    except Exception:
        return 0.0


def decode_wave(path: pathlib.Path) -> np.ndarray:
    """Decode to 16kHz float32 mono via ffmpeg (avoids faster-whisper/PyAV mismatch)."""
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ar", "16000", "-ac", "1", "-f", "f32le", "pipe:1"],
        capture_output=True, timeout=120,
    )
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg decode failed {path}: {r.stderr.decode()[:300]}")
    return np.frombuffer(r.stdout, dtype=np.float32).copy()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    args = ap.parse_args()

    work = resolve_work(args.work)
    txt_dir = work / "audio/lines_txt"
    txt_files = sorted(txt_dir.glob("*.txt"))
    if not txt_files:
        raise SystemExit(f"No script text files found in {txt_dir}")

    # Prefer stable-ts forced alignment if installed; else faster-whisper
    use_stable = False
    try:
        import stable_whisper
        model = stable_whisper.load_faster_whisper("base.en", device="cpu", compute_type="int8")
        use_stable = True
        print("ALIGNER: stable-ts (forced alignment on faster-whisper base.en)")
    except Exception:
        from faster_whisper import WhisperModel
        model = WhisperModel("base.en", device="cpu", compute_type="int8")
        print("ALIGNER: faster-whisper base.en (CPU int8)")

    out = {}
    bad = []
    for tf in txt_files:
        slug = tf.stem
        script = tf.read_text().strip()
        mp3 = work / f"audio/lines/{slug}.mp3"
        if not mp3.exists():
            print(f"MISSING {slug}")
            bad.append(slug)
            continue

        d = dur(mp3)
        if use_stable:
            res = model.align(str(mp3), script, language="en")
            words = [
                {"w": w.word.strip(), "start": round(float(w.start), 3), "end": round(float(w.end), 3)}
                for seg in res.segments for w in seg.words
            ]
            transcript = " ".join(w["w"] for w in words)
            sim = 1.0
        else:
            segs, _ = model.transcribe(decode_wave(mp3), beam_size=5, word_timestamps=True)
            words, texts = [], []
            for s in segs:
                texts.append(s.text)
                for w in (s.words or []):
                    words.append({"w": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3)})
            transcript = "".join(texts).strip()
            sim = difflib.SequenceMatcher(None, norm(script), norm(transcript)).ratio()

        sw = len(norm(script))
        wpm = (sw / d * 60.0) if d > 0 else 0.0
        max_gap = max((b["start"] - a["end"] for a, b in zip(words, words[1:])), default=0.0)
        out[slug] = {
            "script": script,
            "transcript": transcript,
            "duration": round(d, 3),
            "similarity": round(sim, 3),
            "words": words,
        }
        flags = []
        if sim < 0.85:
            flags.append("SIM<0.85")
            bad.append(slug)
        if max_gap >= 0.80:
            flags.append(f"GAP={max_gap:.2f}s")
        flag_str = "  <<< " + ",".join(flags) if flags else ""
        print(f"{slug:10s} {d:6.2f}s wpm={wpm:5.1f} sim={sim:.2f} maxgap={max_gap:.2f}s{flag_str}")
        if sim < 0.85:
            print(f"   script: {script}")
            print(f"   heard : {transcript}")

    out_path = work / "audio/words.json"
    out_path.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    print(f"\nWROTE {out_path} ({len(out)} lines)")
    print("BAD:", bad if bad else "none")


if __name__ == "__main__":
    main()
