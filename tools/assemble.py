#!/usr/bin/env python3
"""Assemble final 1080x1920 vertical video from <work>/episode.json, plan.json, frames/, and audio/.

Stages:
  audio    voice lines + sidechain-ducked beds + SFX cues -> two-pass loudnorm (-14 LUFS, -1.5 dBTP)
  scale    frames/ -> frames_final/ (9:16 crop, 1080x1920, strict missing-frame abort)
  captions PIL captions clamped to universal Shorts/Reels/TikTok safe zone (pop or 1-3 word chunk mode)
  encode   strict TV-range yuv420p H.264 + AAC 160k -> <work>/renders/<output_name>

Usage:
  .venv/bin/python tools/assemble.py [--work episodes/02-<slug>] [--audio-only|--video-only]
                                     [--caption-mode pop|chunk] [--skip-captions] [--no-duck] [--allow-partial]
"""
import argparse, difflib, json, math, pathlib, re, subprocess, sys, wave
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import resolve_work, load_episode

SR = 48000
FONT_PATH = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
# Universal Shorts/Reels/TikTok safe box (1080x1920): x=120..888 (max 820px centered slightly left), y<=1248
SAFE_MAX_W = 820
CAPTION_CENTER_Y = 1140  # ~59.4% height, safely above bottom 672px UI block


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print("CMD FAIL:", " ".join(cmd[:8]), "\n", r.stderr[-1500:])
        raise SystemExit(1)
    return r


def read_wav(path: pathlib.Path) -> np.ndarray:
    with wave.open(str(path)) as w:
        n = w.getnframes()
        data = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32767.0
        assert w.getframerate() == SR and w.getnchannels() == 1, (path, w.getframerate(), w.getnchannels())
    return data


def write_wav(path: pathlib.Path, buf: np.ndarray):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = (np.clip(buf, -1, 1) * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())


def expected_indices(seg: dict, fps: int) -> list[int]:
    i0 = math.floor(seg["g0"] * fps)
    i1 = math.ceil(seg["g1"] * fps)
    return [i for i in range(i0, i1 + 1) if seg["g0"] - 1e-6 <= i / fps <= seg["g1"] + 1e-6]


def seg_frame_counts(work: pathlib.Path, plan: dict, fps: int = 30):
    frames_dir = work / "frames"
    actual, expected = {}, {}
    for s in plan["scenes"]:
        idxs = expected_indices(s, fps)
        expected[s["id"]] = len(idxs)
        actual[s["id"]] = sum(
            1 for i in idxs if (frames_dir / f"{i:06d}.jpg").exists() and (frames_dir / f"{i:06d}.jpg").stat().st_size > 1000
        )
    return actual, expected


def out_timeline(plan: dict, counts: dict, fps: int = 30):
    """Returns (seg_out: {id: (start_s, dur_s)}, line_out: {slug: t}, total_s) with scene gaps removed."""
    seg_out = {}
    cursor = 0.0
    use_counts = all(c > 0 for c in counts.values())
    for s in plan["scenes"]:
        dur = counts[s["id"]] / fps if use_counts else (s["g1"] - s["g0"])
        seg_out[s["id"]] = (cursor, dur)
        cursor += dur
    line_out = {}
    for slug, ln in plan["lines"].items():
        seg = next(s for s in plan["scenes"] if s["id"] == ln["scene"])
        so, _ = seg_out[seg["id"]]
        line_out[slug] = so + (ln["g0"] - seg["g0"])
    return seg_out, line_out, cursor


def word_out_time(slug: str, word: str, occ: int, words: dict, line_out: dict) -> float:
    ws = words[slug]["words"]
    term = re.sub(r"[^a-z0-9']", "", word.lower())
    hits = [w for w in ws if term in re.sub(r"[^a-z0-9']", "", w["w"].lower())]
    if not hits:
        print("WARN word not found:", slug, word)
        return line_out[slug]
    occ = min(occ, len(hits) - 1)
    return line_out[slug] + hits[occ]["start"]


def resolve_sfx_cues(cfg: dict, plan: dict, words: dict, seg_out: dict, line_out: dict):
    seg_by_id = {s["id"]: s for s in plan["scenes"]}
    resolved = []
    for cue in cfg.get("sfx_cues", []):
        ctype = cue["type"]
        if ctype == "word":
            t = word_out_time(cue["slug"], cue["word"], cue.get("occ", 0), words, line_out) + cue.get("offset", 0.0)
        elif ctype == "scene":
            t = seg_out[cue["scene"]][0] + cue.get("offset", 0.0)
        elif ctype == "scene_end":
            o, d = seg_out[cue["scene"]]
            t = o + d + cue.get("offset", 0.0)
        elif ctype == "local":
            sid = cue["scene"]
            t = seg_out[sid][0] + (cue["local_t"] - seg_by_id[sid]["l0"])
        else:
            raise ValueError(f"Unknown SFX cue type: {ctype}")
        resolved.append((max(0.0, t), cue["file"], cue["gain_db"]))
    return resolved


# ---------------------------------------------------------------- audio
def place_sig(buf: np.ndarray, sig: np.ndarray, at_s: float, gain_db: float = 0.0,
              fade_in: float = 0.0, fade_out: float = 0.0, max_dur=None):
    if len(sig) == 0:
        return
    g = 10 ** (gain_db / 20.0)
    i0 = int(at_s * SR)
    seg = sig.copy()
    if max_dur is not None:
        seg = seg[: int(max_dur * SR)]
    if fade_in > 0:
        n = min(int(fade_in * SR), len(seg))
        seg[:n] *= np.linspace(0, 1, n)
    if fade_out > 0:
        n = min(int(fade_out * SR), len(seg))
        seg[-n:] *= np.linspace(1, 0, n)
    n = min(len(seg), len(buf) - i0)
    if n > 0 and i0 >= 0:
        buf[i0 : i0 + n] += g * seg[:n]


def build_audio(work: pathlib.Path, cfg: dict, plan: dict, counts: dict, fps: int, use_duck: bool = True):
    words = json.loads((work / "audio/words.json").read_text())
    seg_out, line_out, total = out_timeline(plan, counts, fps)
    print("OUT TIMELINE total:", round(total, 2), "s")

    dec = work / "audio/decoded"
    dec.mkdir(exist_ok=True)
    line_audio = {}
    for slug in words:
        src = work / f"audio/lines/{slug}.mp3"
        dst = dec / f"{slug}.wav"
        if not dst.exists() or src.stat().st_mtime > dst.stat().st_mtime:
            run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(dst)])
        line_audio[slug] = read_wav(dst)

    n_samples = int((total + 1.0) * SR)
    voice_buf = np.zeros(n_samples, dtype=np.float32)
    bed_buf = np.zeros(n_samples, dtype=np.float32)
    sfx_buf = np.zeros(n_samples, dtype=np.float32)

    # Voice stem
    for slug in plan["lines"]:
        le = words[slug]["words"][-1]["end"]
        sig = line_audio[slug][: int((le + 0.3) * SR)]
        place_sig(voice_buf, sig, line_out[slug], 0.0)

    # Beds stem
    bed_cache = {}
    for b in cfg.get("beds", []):
        sid, fname, gdb, max_dur = b["scene"], b["file"], b["gain_db"], b.get("max_dur")
        if sid not in seg_out:
            continue
        if fname not in bed_cache:
            bed_cache[fname] = read_wav(work / "audio/beds" / fname)
        o, d = seg_out[sid]
        bed = bed_cache[fname]
        if fname in ("bed_numbers.wav", "bed_piano_soft.wav"):
            segd = next(s for s in plan["scenes"] if s["id"] == sid)
            start = int(segd["g0"] * SR)
            piece = bed[start : start + int(d * SR)]
        else:
            piece = bed[: int(d * SR)]
        place_sig(bed_buf, piece, o, gdb, fade_in=0.25, fade_out=0.35, max_dur=max_dur)

    # SFX stem
    sfx_cache = {}
    for t, fname, gdb in resolve_sfx_cues(cfg, plan, words, seg_out, line_out):
        if fname not in sfx_cache:
            sfx_cache[fname] = read_wav(work / "audio/sfx" / fname)
        place_sig(sfx_buf, sfx_cache[fname], t, gdb)
        print(f"  SFX {fname} @ {t:.2f}s gain {gdb}dB")

    n_trim = int(total * SR)
    voice_wav = work / "audio/stem_voice.wav"
    bed_wav = work / "audio/stem_bed.wav"
    mix_pre = work / "audio/mix_pre.wav"

    if use_duck and np.max(np.abs(bed_buf)) > 1e-5:
        write_wav(voice_wav, voice_buf[:n_trim])
        write_wav(bed_wav, bed_buf[:n_trim])
        ducked_bed = work / "audio/stem_bed_ducked.wav"
        run([
            "ffmpeg", "-y", "-v", "error", "-i", str(bed_wav), "-i", str(voice_wav),
            "-filter_complex",
            f"[0:a]apad=pad_dur=1[b];[1:a]apad=pad_dur=1[v];"
            f"[b][v]sidechaincompress=threshold=0.035:ratio=8:attack=20:release=420,atrim=duration={total:.3f}[out]",
            "-map", "[out]", "-ar", str(SR), "-ac", "1", "-c:a", "pcm_s16le", str(ducked_bed),
        ])
        bed_final = read_wav(ducked_bed)
        n_min = min(n_trim, len(bed_final))
        buf = voice_buf[:n_min] + bed_final[:n_min] + sfx_buf[:n_min]
        print("DUCKING: FFmpeg sidechaincompress applied")
    else:
        buf = voice_buf[:n_trim] + bed_buf[:n_trim] + sfx_buf[:n_trim]

    peak = float(np.max(np.abs(buf)))
    if peak > 0.95:
        buf *= 0.95 / peak
    write_wav(mix_pre, buf)

    # Two-pass loudnorm with -1.5 dBTP ceiling so AAC encode stays <= -1.0 dBTP
    r1 = subprocess.run(
        ["ffmpeg", "-y", "-v", "info", "-i", str(mix_pre),
         "-af", "loudnorm=I=-14:TP=-1.5:LRA=4:print_format=json", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    mj = re.search(r"\{\s*\"input_i\".*?\}", r1.stderr, re.S)
    stats = json.loads(mj.group(0)) if mj else None
    if stats:
        af = (
            f"loudnorm=I=-14:TP=-1.5:LRA=4:measured_I={stats['input_i']}:measured_TP={stats['input_tp']}:"
            f"measured_LRA={stats['input_lra']}:measured_thresh={stats['input_thresh']}:"
            f"offset={stats['target_offset']}:linear=true"
        )
    else:
        af = "loudnorm=I=-14:TP=-1.5:LRA=4"
    run(["ffmpeg", "-y", "-v", "error", "-i", str(mix_pre), "-af", af, "-ar", str(SR), str(work / "audio/master.wav")])
    print("MASTER -> audio/master.wav (target -14 LUFS, -1.5 dBTP)")
    return seg_out, line_out, total


# ---------------------------------------------------------------- video & captions
def scale_frames(work: pathlib.Path, plan: dict, actual: dict, expected: dict, fps: int, allow_partial: bool = False):
    shortfalls = {sid: (actual[sid], expected[sid]) for sid in expected if actual[sid] < expected[sid]}
    if shortfalls and not allow_partial:
        print("ABORT (G4): missing frames detected (actual < expected):", shortfalls)
        print("Re-render missing scenes or pass --allow-partial to override.")
        raise SystemExit(1)
    if any(c == 0 for c in actual.values()):
        print("ABORT: zero-frame segment(s):", [s for s, c in actual.items() if c == 0])
        raise SystemExit(1)

    out = work / "frames_final"
    out.mkdir(exist_ok=True)
    for f in out.glob("*.jpg"):
        f.unlink()
    tmp = work / "frames_tmp"
    tmp.mkdir(exist_ok=True)
    idx_out = 0
    for s in plan["scenes"]:
        idxs = [i for i in expected_indices(s, fps) if (work / "frames" / f"{i:06d}.jpg").exists()]
        for f in tmp.glob("*.jpg"):
            f.unlink()
        run([
            "ffmpeg", "-y", "-v", "error", "-framerate", str(fps), "-start_number", str(idxs[0]),
            "-i", str(work / "frames/%06d.jpg"),
            "-vf", "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920",
            "-frames:v", str(len(idxs)), "-q:v", "3", str(tmp / "%06d.jpg"),
        ])
        produced = sorted(tmp.glob("*.jpg"))
        for j, pf in enumerate(produced):
            pf.replace(out / f"{idx_out + j:06d}.jpg")
        idx_out += len(produced)
        print(f"  scaled {s['id']}: {len(produced)} frames")
    return out


def align_words(work: pathlib.Path, slug: str, ws: list):
    sw = (work / f"audio/lines_txt/{slug}.txt").read_text().strip().split()
    norm = lambda x: re.sub(r"[^a-z0-9']", "", x.lower())
    a = [norm(x) for x in sw]
    b = [norm(x["w"]) for x in ws]
    sm = difflib.SequenceMatcher(None, a, b, autojunk=False)
    out = [None] * len(sw)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                out[i1 + k] = ws[j1 + k]["start"]
        elif tag == "replace":
            starts = [ws[j]["start"] for j in range(j1, j2)] or [(ws[j1 - 1]["end"] if j1 > 0 else 0.0)]
            for k in range(i2 - i1):
                out[i1 + k] = starts[min(k, len(starts) - 1)]
        elif tag == "delete":
            prev = out[i1 - 1] if i1 > 0 and out[i1 - 1] is not None else 0.0
            nxt = ws[j1]["start"] if j1 < len(ws) else (ws[-1]["end"] if ws else prev + 0.3)
            for k in range(i1, i2):
                out[k] = prev + (nxt - prev) * (k - i1 + 1) / ((i2 - i1) + 1)
    last = 0.0
    for i in range(len(out)):
        if out[i] is None:
            out[i] = last
        last = out[i]
    res = []
    for i, wtxt in enumerate(sw):
        st = out[i]
        en = out[i + 1] if i + 1 < len(out) else (ws[-1]["end"] if ws else st + 0.3)
        res.append({"w": wtxt, "start": st, "end": en})
    return res


def chunk_words(ws: list, mode: str = "pop"):
    if mode == "pop":
        return [[{"w": re.sub(r"[,.;:!?\"'—]+$", "", w["w"]).strip() or w["w"], "start": w["start"], "end": w["end"]}] for w in ws]
    chunks, cur = [], []
    for w in ws:
        cur.append(w)
        if len(cur) >= 3 or (w["w"].strip().endswith((",", ".", "!", "?", "—", "...")) and len(cur) >= 1):
            chunks.append(cur)
            cur = []
    if cur:
        chunks.append(cur)
    if len(chunks) > 1 and len(chunks[-1]) == 1:
        chunks[-2].extend(chunks[-1])
        chunks.pop()
    return chunks


def render_caption_rgba(words_chunk: list, base_size: int, stress: set, names: set, scale: float = 1.0) -> Image.Image:
    size = max(36, int(base_size * scale))
    font = ImageFont.truetype(FONT_PATH, size)
    img = Image.new("RGBA", (1080, 240), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    widths = [d.textlength(w["w"], font=font) for w in words_chunk]
    sp = d.textlength(" ", font=font)
    total = sum(widths) + sp * (len(widths) - 1)
    if total > SAFE_MAX_W:
        font = ImageFont.truetype(FONT_PATH, max(36, int(size * SAFE_MAX_W / total)))
        widths = [d.textlength(w["w"], font=font) for w in words_chunk]
        sp = d.textlength(" ", font=font)
        total = sum(widths) + sp * (len(widths) - 1)
    # Center slightly left (x=504) to clear the right-hand Shorts/TikTok button column
    x = 504 - total / 2
    y = 65
    for w, tw in zip(words_chunk, widths):
        clean = re.sub(r"[^A-Z0-9]", "", w["w"].upper())
        is_hi = clean in stress or clean in names or any(c.isdigit() for c in clean)
        col = (255, 210, 0, 255) if is_hi else (255, 255, 255, 255)
        d.text((x + 4, y + 5), w["w"], font=font, fill=(0, 0, 0, 200), stroke_width=10, stroke_fill=(0, 0, 0, 255))
        d.text((x, y), w["w"], font=font, fill=col, stroke_width=10, stroke_fill=(0, 0, 0, 255))
        x += tw + sp
    return img


def apply_captions(work: pathlib.Path, cfg: dict, frames_final: pathlib.Path, plan: dict, line_out: dict, total: float, fps: int, mode: str):
    words = json.loads((work / "audio/words.json").read_text())
    stress = {w.upper() for w in cfg.get("stress_words", [])}
    names = {w.upper() for w in cfg.get("names", [])}
    base_size = 104 if mode == "pop" else 84

    sched = []
    for slug in plan["lines"]:
        base = line_out[slug]
        ws = align_words(work, slug, words[slug]["words"])
        for ch in chunk_words(ws, mode=mode):
            sched.append((base + ch[0]["start"], ch))
    sched.sort(key=lambda s: s[0])
    sched = [(sched[i][0], sched[i + 1][0] if i + 1 < len(sched) else total, sched[i][1]) for i in range(len(sched))]

    end_card = cfg.get("end_card")
    end_card_from = (total - float(end_card.get("duration", 1.5))) if end_card else total + 10.0
    font_big = ImageFont.truetype(FONT_PATH, 96)

    cache = {}
    nframes = len(list(frames_final.glob("*.jpg")))
    print(f"captioning {nframes} frames (mode={mode}, safe_max_w={SAFE_MAX_W}, y={CAPTION_CENTER_Y})...")
    for fi in range(nframes):
        t = fi / fps
        p = frames_final / f"{fi:06d}.jpg"
        im = Image.open(p).convert("RGB")
        for (t0, t1, ch) in sched:
            if t0 <= t < t1:
                age_frames = int(round((t - t0) * fps))
                # 3-frame pop scale in pop mode (0.78 -> 0.90 -> 1.0)
                scale = (0.78 + 0.11 * age_frames) if (mode == "pop" and age_frames < 2) else 1.0
                key = (" ".join(w["w"] for w in ch), round(scale, 2))
                if key not in cache:
                    cache[key] = render_caption_rgba(ch, base_size, stress, names, scale=scale)
                ov = cache[key]
                im.paste(ov, (0, CAPTION_CENTER_Y - 120), ov)
                break
        if end_card and t >= end_card_from:
            d = ImageDraw.Draw(im)
            txt = end_card["text"]
            tw = d.textlength(txt, font=font_big)
            if tw > SAFE_MAX_W:
                font_big = ImageFont.truetype(FONT_PATH, max(40, int(96 * SAFE_MAX_W / tw)))
                tw = d.textlength(txt, font=font_big)
            x, y = 504 - tw / 2, int(1920 * 0.42)
            d.text((x + 5, y + 6), txt, font=font_big, fill=(0, 0, 0, 255), stroke_width=12, stroke_fill=(0, 0, 0, 255))
            d.text((x, y), txt, font=font_big, fill=(255, 210, 0, 255), stroke_width=12, stroke_fill=(0, 0, 0, 255))
        im.save(p, quality=90)
        if fi % 600 == 0:
            print(f"  caption frame {fi}/{nframes}")


def encode(work: pathlib.Path, cfg: dict, fps: int):
    out = work / "renders" / cfg.get("output_name", "final.mp4")
    out.parent.mkdir(exist_ok=True)
    run([
        "ffmpeg", "-y", "-v", "error", "-framerate", str(fps), "-i", str(work / "frames_final/%06d.jpg"),
        "-i", str(work / "audio/master.wav"),
        "-vf", "scale=in_range=full:out_range=tv,format=yuv420p",
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "medium", "-crf", "17",
        "-c:a", "aac", "-b:a", "160k", "-shortest", str(out),
    ])
    pr = run([
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration,size:stream=width,height,codec_name,pix_fmt",
        "-of", "default=noprint_wrappers=1", str(out),
    ])
    print("ENCODED:", out)
    print(pr.stdout)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or BOUX_WORK or Ep1)")
    ap.add_argument("--audio-only", action="store_true")
    ap.add_argument("--video-only", action="store_true")
    ap.add_argument("--skip-captions", action="store_true")
    ap.add_argument("--caption-mode", choices=["pop", "chunk"], default="pop")
    ap.add_argument("--no-duck", action="store_true", help="Disable FFmpeg sidechaincompress ducking")
    ap.add_argument("--allow-partial", action="store_true", help="Allow missing frames inside segments")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    fps = int(cfg.get("fps", 30))
    plan = json.loads((work / "plan.json").read_text())
    actual, expected = seg_frame_counts(work, plan, fps)
    print("frame counts (actual/expected):", {k: f"{actual[k]}/{expected[k]}" for k in expected})

    if not args.video_only:
        seg_out, line_out, total = build_audio(work, cfg, plan, actual, fps, use_duck=not args.no_duck)
    else:
        seg_out, line_out, total = out_timeline(plan, actual, fps)
    if args.audio_only:
        print("AUDIO ONLY DONE")
        return

    frames_final = scale_frames(work, plan, actual, expected, fps, allow_partial=args.allow_partial)
    if not args.skip_captions:
        apply_captions(work, cfg, frames_final, plan, line_out, total, fps, mode=args.caption_mode)
    encode(work, cfg, fps)
    print("ASSEMBLE DONE")


if __name__ == "__main__":
    main()
