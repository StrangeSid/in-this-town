#!/usr/bin/env python3
"""Generate trend-pace local Kokoro voice lines (pitch-rising asetrate, never atempo).

Reads <work>/episode.json ("cast") and <work>/audio/lines_txt/*.txt.
For each line: Kokoro 24kHz WAV -> trim leading/trailing silence -> asetrate tape-speed -> 48kHz mono MP3.
Prints per-line duration ratio, WPM, and spectral centroid ratio (must rise for tape > 1.0).

Usage:
  .venv/bin/python tools/gen_voice.py --work episodes/02-<slug> [--slugs n01_s1,n02_s2] [--force]
  .venv/bin/python tools/gen_voice.py --work episodes/02-<slug> --samples --voices am_adam,bf_emma,am_eric
"""
import argparse, pathlib, re, subprocess, sys
import numpy as np
import soundfile as sf

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import ROOT, resolve_work, load_episode

TRIM_AF = (
    "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.02,"
    "areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse"
)


def decode_16k(path: pathlib.Path) -> np.ndarray:
    r = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-ar", "16000", "-ac", "1", "-f", "f32le", "pipe:1"],
        capture_output=True, check=True,
    )
    return np.frombuffer(r.stdout, dtype=np.float32)


def spectral_centroid(x: np.ndarray, sr: int = 16000, n: int = 1024, hop: int = 512) -> float:
    win = np.hanning(n)
    freqs = np.fft.rfftfreq(n, 1.0 / sr)
    vals = []
    for i in range(0, max(0, len(x) - n), hop):
        seg = x[i : i + n] * win
        if np.sqrt(np.mean(seg * seg)) < 1e-4:
            continue
        mag = np.abs(np.fft.rfft(seg))
        s = mag.sum()
        if s > 1e-9:
            vals.append(float((mag * freqs).sum() / s))
    return float(np.median(vals)) if vals else 0.0


def ffprobe_dur(path: pathlib.Path) -> float:
    r = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True, text=True, check=True,
    )
    return float(r.stdout.strip())


def pick_cast(slug: str, cast: dict) -> dict:
    # Match longest prefix (e.g. "sh" before "s")
    for prefix in sorted(cast.keys(), key=len, reverse=True):
        if slug.startswith(prefix):
            return cast[prefix]
    raise KeyError(f"No cast prefix in episode.json matches slug '{slug}'")


def synth_one(kokoro, text: str, voice: str, lang: str, speed: float, tape: float, out_mp3: pathlib.Path):
    samples, sr = kokoro.create(text, voice=voice, speed=speed, lang=lang)
    tmp_dir = out_mp3.parent / ".tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    raw = tmp_dir / f"{out_mp3.stem}_raw.wav"
    trim = tmp_dir / f"{out_mp3.stem}_trim.wav"
    sf.write(str(raw), np.asarray(samples, dtype=np.float32), sr)
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(raw), "-af", TRIM_AF, "-ar", str(sr), "-ac", "1", str(trim)],
        check=True,
    )
    rate = int(round(sr * tape))
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-i", str(trim),
         "-af", f"asetrate={rate},aresample=48000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "128k", str(out_mp3)],
        check=True,
    )
    d_raw = ffprobe_dur(trim)
    d_out = ffprobe_dur(out_mp3)
    c_raw = spectral_centroid(decode_16k(trim))
    c_out = spectral_centroid(decode_16k(out_mp3))
    wcount = len(re.findall(r"[A-Za-z0-9']+", text))
    wpm = (wcount / d_out * 60.0) if d_out > 0 else 0.0
    c_ratio = (c_out / c_raw) if c_raw > 0 else 0.0
    raw.unlink(missing_ok=True)
    trim.unlink(missing_ok=True)
    return d_raw, d_out, wpm, c_raw, c_out, c_ratio


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    ap.add_argument("--slugs", default="", help="Comma-separated line slugs to generate")
    ap.add_argument("--force", action="store_true", help="Overwrite existing MP3s")
    ap.add_argument("--samples", action="store_true", help="Generate narrator audition samples instead of full lines")
    ap.add_argument("--voices", default="am_adam,bf_emma,am_eric,am_puck", help="Comma-separated voices for --samples")
    ap.add_argument("--tape", type=float, default=1.30, help="Tape speed factor for --samples")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    from kokoro_onnx import Kokoro
    kokoro = Kokoro(str(ROOT / "models/kokoro-v1.0.onnx"), str(ROOT / "models/voices-v1.0.bin"))

    txt_dir = work / "audio/lines_txt"
    txt_files = sorted(txt_dir.glob("*.txt"))
    if not txt_files:
        raise SystemExit(f"No script line files found in {txt_dir}")

    if args.samples:
        sample_text = txt_files[0].read_text().strip()
        out_dir = work / "audio/voice_samples"
        out_dir.mkdir(parents=True, exist_ok=True)
        print(f"Auditioning on {txt_files[0].name}: {sample_text!r}")
        for v in [x.strip() for x in args.voices.split(",") if x.strip()]:
            lang = "en-gb" if v.startswith(("bf_", "bm_")) else "en-us"
            out = out_dir / f"sample_{v}_x{int(round(args.tape*100))}.mp3"
            d_raw, d_out, wpm, c_raw, c_out, c_ratio = synth_one(kokoro, sample_text, v, lang, 1.0, args.tape, out)
            print(f"  {v:10s} raw={d_raw:4.2f}s out={d_out:4.2f}s wpm={wpm:5.1f} centroid={c_raw:4.0f}->{c_out:4.0f}Hz ({c_ratio:.2f}x) -> {out.name}")
        return

    want = {s.strip() for s in args.slugs.split(",") if s.strip()}
    cast = cfg["cast"]
    out_dir = work / "audio/lines"
    out_dir.mkdir(parents=True, exist_ok=True)
    tot_words = 0
    tot_dur = 0.0
    for tf in txt_files:
        slug = tf.stem
        if want and slug not in want:
            continue
        out_mp3 = out_dir / f"{slug}.mp3"
        if out_mp3.exists() and not args.force:
            print(f"SKIP {slug} (exists; pass --force to regenerate)")
            continue
        c = pick_cast(slug, cast)
        text = tf.read_text().strip()
        d_raw, d_out, wpm, c_raw, c_out, c_ratio = synth_one(
            kokoro, text, c["voice"], c.get("lang", "en-us"), c.get("speed", 1.0), c.get("tape", 1.30), out_mp3
        )
        tot_words += len(re.findall(r"[A-Za-z0-9']+", text))
        tot_dur += d_out
        flags = []
        if c.get("tape", 1.0) >= 1.25 and c_ratio < 1.12:
            flags.append("PITCH-WARN")
        if not (220 <= wpm <= 300):
            flags.append("WPM-WARN")
        flag_str = "  <<< " + ",".join(flags) if flags else ""
        print(f"{slug:10s} {c['voice']:10s} x{c.get('tape',1.3):.2f} {d_raw:4.2f}->{d_out:4.2f}s wpm={wpm:5.1f} cent={c_ratio:.2f}x{flag_str}")

    if tot_dur > 0:
        print(f"\nGENERATED total={tot_dur:.2f}s words={tot_words} avg_wpm={tot_words/tot_dur*60:.1f}")


if __name__ == "__main__":
    main()
