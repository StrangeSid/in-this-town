#!/usr/bin/env python3
"""Assemble final 1080x1920 (9:16) or 1920x1080 (16:9) video from <work>/episode.json,
plan.json, frames/, and audio/.

Stages:
  audio     voice lines + sidechain-ducked beds + SFX cues -> two-pass loudnorm (-14 LUFS, -1.5 dBTP)
  scale     frames/ -> frames_final/ (dynamic 9:16 or 16:9 fit/crop, strict missing-frame abort)
  overlays  WP5 v2 animated overlay system from episode.json overlays[] + choreo_events/*.json
            (2x supersampled Wonderhop x N.SEKAI primitives; max 1 concurrent HUD rule)
  captions  WP5 v2 2x AA Avenir Next Heavy captions clamped to universal safe zone
            (pop or 1-3 word chunk mode, 5f overshoot pop, alert_words coral, blackout skip)
  encode    strict TV-range yuv420p H.264 + AAC 160k -> <work>/renders/<output_name>

Usage:
  .venv/bin/python tools/assemble.py [--work episodes/02-<slug>] [--audio-only|--video-only]
                                     [--caption-mode pop|chunk] [--skip-captions] [--skip-overlays]
                                     [--no-duck] [--allow-partial]
"""
import argparse
import difflib
import json
import math
import pathlib
import re
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import resolve_work, load_episode
import overlays as ov

SR = 48000
FONT_PATH = "/System/Library/Fonts/Avenir Next.ttc"  # index=8 (Heavy) via overlays.load_font
# Universal Shorts/Reels/TikTok safe box (1080x1920): x=120..888 (768px wide), y<=1248
SAFE_MAX_W = 768
CAPTION_CENTER_Y = 1140  # ~59.4% height, safely above bottom 672px UI block

HUD_TYPES = {"charge_bar", "hit_counter", "price_badge", "ranking_card", "chapter_tag"}


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print("CMD FAIL:", " ".join(cmd[:8]), "\n", r.stderr[-1500:])
        raise SystemExit(1)
    return r


def resolve_output_size(cfg: dict) -> tuple[int, int]:
    """Resolve output resolution from cfg['blender']['aspect'] (default 9:16)."""
    bcfg = cfg.get("blender") or {}
    aspect = str(bcfg.get("aspect") or cfg.get("aspect") or "9:16").strip()
    if aspect == "16:9":
        return (1920, 1080)
    return (1080, 1920)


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


# ---------------------------------------------------------------- video: scaling & overlays
def scale_frames(work: pathlib.Path, plan: dict, actual: dict, expected: dict,
                 fps: int, allow_partial: bool = False,
                 size: tuple[int, int] = (1080, 1920)):
    out_w, out_h = size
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
            "-vf", f"scale={out_w}:{out_h}:force_original_aspect_ratio=increase:flags=lanczos,crop={out_w}:{out_h}",
            "-frames:v", str(len(idxs)), "-q:v", "3", str(tmp / "%06d.jpg"),
        ])
        produced = sorted(tmp.glob("*.jpg"))
        for j, pf in enumerate(produced):
            pf.replace(out / f"{idx_out + j:06d}.jpg")
        idx_out += len(produced)
        print(f"  scaled {s['id']}: {len(produced)} frames ({out_w}x{out_h})")
    return out


def collect_overlay_cues(work: pathlib.Path, cfg: dict) -> list[tuple[dict, str]]:
    """Merge manual cfg['overlays'] + auto choreography sidecars (<work>/choreo_events/*.json)."""
    cues: list[tuple[dict, str]] = []
    for idx, cue in enumerate(cfg.get("overlays") or []):
        if isinstance(cue, dict) and cue.get("type"):
            cues.append((dict(cue), f"manual_{idx}"))
    ev_dir = work / "choreo_events"
    if ev_dir.is_dir():
        for jp in sorted(ev_dir.glob("*.json")):
            try:
                data = json.loads(jp.read_text())
            except Exception as exc:
                print(f"WARN choreo_events {jp.name}: {exc}")
                continue
            raw = data.get("overlay_cues") if isinstance(data, dict) else data
            for j, cue in enumerate(raw or []):
                if isinstance(cue, dict) and cue.get("type"):
                    c = dict(cue)
                    if not c.get("scene"):
                        c["_source_shot"] = c.get("_source_shot") or jp.stem
                    cues.append((c, f"{jp.stem}_{j}"))
    return cues


def _plan_scene_globals(plan: dict, fps: int) -> dict[str, tuple[int, int]]:
    out: dict[str, tuple[int, int]] = {}
    for s in plan.get("scenes", []):
        idxs = expected_indices(s, fps)
        if idxs:
            out[str(s["id"])] = (idxs[0], idxs[-1])
        else:
            out[str(s["id"])] = (
                int(math.floor(s["g0"] * fps)),
                int(math.ceil(s["g1"] * fps)),
            )
    return out


def _type_default_frames(spec: dict, fps: int) -> int:
    return ov.default_overlay_frames(spec, fps)


def _resolve_cue_frames(cue: dict, seg_out: dict, plan: dict, fps: int):
    """Resolve overlay timing to inclusive output frame range (f0, f1)."""
    typ = str(cue.get("type", "")).lower()
    plan_glob = _plan_scene_globals(plan, fps)
    total_out = max((o + d for o, d in seg_out.values()), default=0.0)

    # Frame-anchored cues (explicit start_frame / choreo_events sidecar)
    if cue.get("start_frame") is not None:
        fs = int(cue["start_frame"])
        fe = int(cue["end_frame"]) if cue.get("end_frame") is not None else None
        shot = str(cue.get("_source_shot") or cue.get("scene") or "")
        sid = shot if shot in seg_out else (cue.get("scene") if cue.get("scene") in seg_out else None)
        if sid is None:
            for psid, (g0f, g1f) in plan_glob.items():
                if psid in seg_out and g0f <= fs <= g1f:
                    sid = psid
                    break
        if sid is not None and sid in plan_glob and sid in seg_out:
            g0f, g1f = plan_glob[sid]
            seg_f0 = int(round(seg_out[sid][0] * fps))
            if fs < g0f:
                # relative to shot/scene start
                if fe is None:
                    fe = fs + _type_default_frames(cue, fps) - 1
                return seg_f0 + fs, seg_f0 + fe
            if g0f <= fs <= g1f:
                # global episode render frame inside known shot
                if fe is None:
                    fe = fs + _type_default_frames(cue, fps) - 1
                return seg_f0 + (fs - g0f), seg_f0 + (fe - g0f)
        if fe is None:
            fe = fs + _type_default_frames(cue, fps) - 1
        return fs, fe

    # Time-anchored cues
    start_t = None
    end_t = None
    if cue.get("scene") in seg_out:
        sid = cue["scene"]
        s_off, s_dur = seg_out[sid]
        if cue.get("t0") is not None:
            start_t = s_off + float(cue["t0"])
        if cue.get("t1") is not None:
            end_t = s_off + float(cue["t1"])
        elif start_t is not None:
            end_t = s_off + s_dur
    if start_t is None and cue.get("abs_t0") is not None:
        start_t = float(cue["abs_t0"])
        if cue.get("abs_t1") is not None:
            end_t = float(cue["abs_t1"])
        else:
            end_t = start_t + _type_default_frames(cue, fps) / float(fps)
    if start_t is None and cue.get("t0") is not None:
        start_t = float(cue["t0"])
        if cue.get("t1") is not None:
            end_t = float(cue["t1"])
        else:
            end_t = start_t + _type_default_frames(cue, fps) / float(fps)
    if start_t is None:
        return None

    if end_t is None:
        end_t = start_t + _type_default_frames(cue, fps) / float(fps)
    f0 = int(round(start_t * fps))
    f1 = int(round(end_t * fps)) - 1
    if f1 < f0:
        f1 = f0 + max(1, _type_default_frames(cue, fps)) - 1
    return f0, f1


def _enforce_hud_concurrency(items: list[dict]) -> list[dict]:
    """Enforce max 1 concurrent non-speedline/non-flash HUD element (2 only if both vs_pair)."""
    active_by_frame: dict[int, list[dict]] = {}
    accepted: list[dict] = []
    order = sorted(range(len(items)), key=lambda k: (items[k]["f0"], items[k]["idx"]))
    for k in order:
        item = items[k]
        typ = str(item["cue"].get("type", "")).lower()
        if typ not in HUD_TYPES:
            accepted.append(item)
            continue
        f0, f1 = item["f0"], item["f1"]
        vs = bool(item["cue"].get("vs_pair", False))

        def is_ok(frame: int) -> bool:
            active = active_by_frame.get(frame)
            if not active:
                return True
            if vs and len(active) < 2 and all(bool(o["cue"].get("vs_pair", False)) for o in active):
                return True
            return False

        cur_f0, cur_f1 = f0, f1
        while cur_f0 <= cur_f1 and not is_ok(cur_f0):
            conflicts = active_by_frame.get(cur_f0, [])
            cur_f0 = max(o["f1"] for o in conflicts) + 1
        if cur_f0 > cur_f1:
            print(f"WARN overlay concurrency: dropped HUD cue {item['uid']} ({typ})")
            continue
        for f in range(cur_f0, cur_f1 + 1):
            if not is_ok(f):
                cur_f1 = f - 1
                break
        if cur_f1 < cur_f0:
            print(f"WARN overlay concurrency: dropped HUD cue {item['uid']} ({typ})")
            continue
        if (cur_f0, cur_f1) != (f0, f1):
            print(f"WARN overlay concurrency: trimmed {item['uid']} ({typ}) {f0}..{f1} -> {cur_f0}..{cur_f1}")
        item["f0"], item["f1"] = cur_f0, cur_f1
        for f in range(cur_f0, cur_f1 + 1):
            active_by_frame.setdefault(f, []).append(item)
        accepted.append(item)
    accepted.sort(key=lambda it: (it["f0"], it["idx"]))
    return accepted


def _overlay_priority(item: dict) -> int:
    typ = str(item["cue"].get("type", "")).lower()
    if typ in ("speedlines_radial", "speedlines_horiz"):
        return 0
    if typ == "ranking_card":
        return 2
    if typ == "impact_flash":
        return 3
    return 1


def apply_overlays(work: pathlib.Path, cfg: dict, frames_final: pathlib.Path,
                   seg_out: dict, fps: int, size: tuple[int, int]) -> list[tuple[int, int]]:
    """Composite episode overlays onto frames_final before captions.

    Returns sorted caption blackout frame ranges `(f_start, f_end)` inclusive for
    active `ranking_card`, `chapter_tag`, and `hard_cut_dip` cues.
    """
    raw_cues = collect_overlay_cues(work, cfg)
    if not raw_cues:
        return []
    nframes = len(list(frames_final.glob("*.jpg")))
    if nframes <= 0:
        return []
    plan_path = work / "plan.json"
    plan = json.loads(plan_path.read_text()) if plan_path.exists() else {"scenes": []}

    items = []
    for idx, (cue, uid) in enumerate(raw_cues):
        fr = _resolve_cue_frames(cue, seg_out, plan, fps)
        if fr is None:
            print(f"WARN overlay {uid} ({cue.get('type')}): unresolved timing, skipped")
            continue
        f0, f1 = max(0, int(fr[0])), min(nframes - 1, int(fr[1]))
        if f0 > f1 or f1 < 0:
            continue
        items.append({"cue": cue, "uid": uid, "idx": idx, "f0": f0, "f1": f1})

    accepted = _enforce_hud_concurrency(items)
    if not accepted:
        return []

    active_by_frame: list[list[tuple[dict, int]]] = [[] for _ in range(nframes)]
    blackouts: list[tuple[int, int]] = []
    for item in accepted:
        f0, f1 = item["f0"], item["f1"]
        for f in range(f0, f1 + 1):
            active_by_frame[f].append((item, f - f0))
        typ = str(item["cue"].get("type", "")).lower()
        if typ in ("ranking_card", "chapter_tag"):
            blackouts.append((f0, f1))
        elif typ == "impact_flash" and str(item["cue"].get("preset", "white_double")).lower() == "hard_cut_dip":
            blackouts.append((f0, min(nframes - 1, f0 + 5)))  # 6f post-hardcut blackout

    # Merge overlapping blackout ranges
    blackouts.sort()
    merged: list[tuple[int, int]] = []
    for a, b in blackouts:
        if merged and a <= merged[-1][1] + 1:
            merged[-1] = (merged[-1][0], max(merged[-1][1], b))
        else:
            merged.append((a, b))

    # Frame cache keyed on (cue_id, cache_state_key) with byte budget
    cache: dict = {}
    cache_bytes = 0
    max_cache_bytes = 128 * 1024 * 1024
    frame_cache_hits = 0
    touched = 0

    for fi in range(nframes):
        acts = active_by_frame[fi]
        if not acts:
            continue
        p = frames_final / f"{fi:06d}.jpg"
        if not p.exists():
            continue
        im = Image.open(p).convert("RGB")
        frame_changed = False
        acts_sorted = sorted(acts, key=lambda pair: (_overlay_priority(pair[0]), pair[0]["idx"]))
        for item, rel in acts_sorted:
            cue = item["cue"]
            typ = str(cue.get("type", "")).lower()
            total_f = item["f1"] - item["f0"] + 1
            spec = dict(cue)
            spec["_total_frames"] = total_f
            if typ == "impact_flash":
                preset = str(cue.get("preset", "white_double")).lower()
                if preset == "hard_cut_dip":
                    # 0f flash: blackout marker only; frame pixels stay untouched
                    continue
                limit = 4 if preset == "white_double" else (6 if preset == "elemental_bloom" else 0)
                if rel >= limit:
                    continue
            state_key = ov.overlay_state_key(spec, rel, fps, total_f)
            cacheable = state_key is not None and typ != "impact_flash"
            ckey = (item["uid"], state_key) if cacheable else None
            overlay = cache.get(ckey) if ckey is not None else None
            if overlay is not None:
                frame_cache_hits += 1
            else:
                if typ == "impact_flash":
                    overlay = ov.render_overlay_frame(spec, rel, fps, size, base_frame=im)
                else:
                    overlay = ov.render_overlay_frame(spec, rel, fps, size, base_frame=None)
                if ckey is not None:
                    bsize = overlay.width * overlay.height * 4
                    if cache_bytes + bsize <= max_cache_bytes:
                        cache[ckey] = overlay
                        cache_bytes += bsize
            if typ == "impact_flash":
                amin, amax = overlay.getchannel("A").getextrema()
                if amax > 0:
                    if amin == 255:
                        im = overlay.convert("RGB")
                        frame_changed = True
                    else:
                        rgba = im.convert("RGBA")
                        rgba.alpha_composite(overlay)
                        im = rgba.convert("RGB")
                        frame_changed = True
            else:
                im.paste(overlay, (0, 0), overlay)
                frame_changed = True
        if frame_changed:
            im.save(p, quality=92)
            touched += 1

    print(f"  overlays: {len(accepted)} active cue(s), {touched} composited frame(s), "
          f"cache hits={frame_cache_hits}, blackout={merged}")
    return merged


# ---------------------------------------------------------------- video: captions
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


def _caption_scale_for_age(age_frames: float) -> float:
    """5f overshoot pop: 0.72 -> ~1.08 -> 1.00 driven by ease_pop."""
    if age_frames >= 4.5:
        return 1.0
    u = 0.0 if age_frames <= 0.0 else min(1.0, age_frames / 4.5)
    e = ov.ease_pop(u)
    sc = 0.72 + 0.28 * e
    if sc > 1.0:
        sc = 1.0 + (sc - 1.0) * 2.5
    return sc


def render_caption_rgba(words_chunk: list, base_size: int, stress: set, names: set,
                        scale: float = 1.0, alert_words=None,
                        size: tuple[int, int] = (1080, 1920),
                        scales: list[float] | None = None) -> Image.Image:
    """2x supersampled Avenir Next Heavy caption strip (RGBA)."""
    w, h = size
    cs = 1.0 if h >= w else 0.72
    band_h = int(round(220 * cs))
    canvas2 = Image.new("RGBA", (w * 2, band_h * 2), (0, 0, 0, 0))
    d = ImageDraw.Draw(canvas2)
    n = len(words_chunk)
    if scales is None:
        scales = [scale] * n
    elif len(scales) < n:
        scales = list(scales) + [scale] * (n - len(scales))

    alert_set = {re.sub(r"[^A-Z0-9]", "", str(x).upper()) for x in (alert_words or [])}
    stress_set = set(stress or ())
    names_set = set(names or ())
    stroke_w2 = int(round(12 * cs * 2))
    # Keep stroke inside the universal caption safe box (x in [120, 888] on 9:16)
    safe_inner_w = (SAFE_MAX_W if h >= w else int(w * 0.82)) - 2 * 12 * cs
    max_w2 = int(safe_inner_w * 2)
    center_x2 = (504 if h >= w else w // 2) * 2
    cy2 = band_h  # vertical center of 2x band
    shadow_dy2 = int(round(6 * cs * 2))

    def build_fonts(shrink: float = 1.0):
        out = []
        for j, wo in enumerate(words_chunk):
            sz = max(24, int(round(base_size * float(scales[j]) * 2 * shrink)))
            out.append(ov.load_font("display", sz))
        return out

    def measure(fonts):
        widths = [d.textlength(str(wo["w"]), font=f) for wo, f in zip(words_chunk, fonts)]
        sp = d.textlength(" ", font=fonts[0]) * 0.90 if fonts else 0.0
        sp = max(8.0, sp)
        total = sum(widths) + sp * max(0, n - 1)
        return widths, sp, total

    fonts = build_fonts(1.0)
    widths, sp, total = measure(fonts)
    if total > max_w2 and total > 0:
        fonts = build_fonts(max_w2 / total * 0.985)
        widths, sp, total = measure(fonts)

    x2 = center_x2 - total / 2.0
    for wo, f, tw in zip(words_chunk, fonts, widths):
        raw = str(wo["w"])
        clean = re.sub(r"[^A-Z0-9]", "", raw.upper())
        if clean in alert_set:
            col = ov.ALERT_CORAL
        elif clean in stress_set or clean in names_set or any(ch.isdigit() for ch in clean):
            col = ov.GOLD_PRESTIGE
        else:
            col = ov.WHITE
        wcx2 = x2 + tw / 2.0
        # Solid (0, +6px) #070A12 hard shadow
        d.text((wcx2, cy2 + shadow_dy2), raw, font=f, fill=ov.INK_OUTLINE,
               stroke_width=stroke_w2, stroke_fill=ov.INK_OUTLINE, anchor="mm")
        d.text((wcx2, cy2), raw, font=f, fill=col,
               stroke_width=stroke_w2, stroke_fill=ov.INK_OUTLINE, anchor="mm")
        x2 += tw + sp
    return canvas2.resize((w, band_h), Image.LANCZOS)


def _render_end_card_rgba(text: str, size: tuple[int, int]) -> Image.Image:
    w, h = size
    cs = 1.0 if h >= w else 0.72
    font_px = int(round(96 * cs))
    font2 = ov.load_font("display", font_px * 2)
    d = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    max_w2 = int(((SAFE_MAX_W if h >= w else int(w * 0.82)) - 24 * cs) * 2)
    tw = d.textlength(text, font=font2)
    if tw > max_w2 and tw > 0:
        font_px = max(28, int(round(font_px * max_w2 / tw)))
        font2 = ov.load_font("display", font_px * 2)
        tw = d.textlength(text, font=font2)
    stroke2 = int(round(12 * cs * 2))
    sh2 = int(round(6 * cs * 2))
    bw = int(tw + 2 * stroke2 + 80)
    bh = int(font_px * 2 * 1.45 + 2 * stroke2 + sh2 + 40)
    if bw % 2:
        bw += 1
    if bh % 2:
        bh += 1
    local = Image.new("RGBA", (bw, bh), (0, 0, 0, 0))
    ld = ImageDraw.Draw(local)
    c = (bw // 2, bh // 2)
    ld.text((c[0], c[1] + sh2), text, font=font2, fill=ov.INK_OUTLINE,
            stroke_width=stroke2, stroke_fill=ov.INK_OUTLINE, anchor="mm")
    ld.text((c[0], c[1]), text, font=font2, fill=ov.GOLD_PRESTIGE,
            stroke_width=stroke2, stroke_fill=ov.INK_OUTLINE, anchor="mm")
    return local.resize((bw // 2, bh // 2), Image.LANCZOS)


def apply_captions(work: pathlib.Path, cfg: dict, frames_final: pathlib.Path,
                   plan: dict, line_out: dict, total: float, fps: int, mode: str,
                   blackout_ranges: list[tuple[int, int]] | None = None,
                   size: tuple[int, int] = (1080, 1920)):
    words = json.loads((work / "audio/words.json").read_text())
    stress = {w.upper() for w in cfg.get("stress_words", [])}
    names = {w.upper() for w in cfg.get("names", [])}
    alert_words = cfg.get("alert_words") or []
    blackout = list(blackout_ranges or [])

    w, h = size
    cs = 1.0 if h >= w else 0.72
    base_size = int(round((98 if mode == "pop" else 78) * cs))
    caption_center_y = CAPTION_CENTER_Y if h >= w else int(round(h * 0.86))
    caption_center_x = 504 if h >= w else w // 2

    sched = []
    for slug in plan["lines"]:
        base = line_out[slug]
        ws = align_words(work, slug, words[slug]["words"])
        for ch in chunk_words(ws, mode=mode):
            sched.append({
                "t0": base + float(ch[0]["start"]),
                "onsets": [base + float(x["start"]) for x in ch],
                "words": ch,
            })
    sched.sort(key=lambda s: s["t0"])
    for i, item in enumerate(sched):
        item["t1"] = sched[i + 1]["t0"] if i + 1 < len(sched) else total

    end_card = cfg.get("end_card")
    end_card_from = (total - float(end_card.get("duration", 1.5))) if end_card else total + 10.0
    end_overlay = _render_end_card_rgba(end_card["text"], size) if end_card else None
    end_y = int(round(h * (0.42 if h >= w else 0.36)))

    def is_blackout(fi: int) -> bool:
        for a, b in blackout:
            if a <= fi <= b:
                return True
        return False

    cache: dict = {}
    nframes = len(list(frames_final.glob("*.jpg")))
    print(f"captioning {nframes} frames (mode={mode}, 2x AA Avenir Next Heavy, "
          f"base={base_size}px, y={caption_center_y}, blackout={blackout})...")
    active_idx = -1
    for fi in range(nframes):
        t = fi / fps
        while active_idx + 1 < len(sched) and t >= sched[active_idx + 1]["t0"]:
            active_idx += 1
        active = None
        if 0 <= active_idx < len(sched):
            cand = sched[active_idx]
            if cand["t0"] <= t < cand["t1"]:
                active = cand

        if is_blackout(fi):
            continue

        drew = False
        p = frames_final / f"{fi:06d}.jpg"
        im = None
        if active is not None:
            ch = active["words"]
            scales = []
            for onset in active["onsets"]:
                age_f = fi - onset * fps
                scales.append(round(_caption_scale_for_age(age_f), 2))
            key = (mode, tuple(x["w"] for x in ch), tuple(scales))
            ov_img = cache.get(key)
            if ov_img is None:
                ov_img = render_caption_rgba(
                    ch, base_size, stress, names, scales=scales,
                    alert_words=alert_words, size=size,
                )
                if len(cache) < 256:
                    cache[key] = ov_img
            im = Image.open(p).convert("RGB")
            y0 = caption_center_y - ov_img.height // 2
            im.paste(ov_img, (0, y0), ov_img)
            drew = True

        if end_overlay is not None and t >= end_card_from:
            if im is None:
                im = Image.open(p).convert("RGB")
            im.paste(end_overlay, (caption_center_x - end_overlay.width // 2,
                                   end_y - end_overlay.height // 2), end_overlay)
            drew = True

        if drew:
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
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    ap.add_argument("--audio-only", action="store_true")
    ap.add_argument("--video-only", action="store_true")
    ap.add_argument("--skip-captions", action="store_true")
    ap.add_argument("--skip-overlays", action="store_true", help="Skip episode overlays[] / choreo_events overlay cues")
    ap.add_argument("--caption-mode", choices=["pop", "chunk"], default="pop")
    ap.add_argument("--no-duck", action="store_true", help="Disable FFmpeg sidechaincompress ducking")
    ap.add_argument("--allow-partial", action="store_true", help="Allow missing frames inside segments")
    args = ap.parse_args()

    work = resolve_work(args.work)
    cfg = load_episode(work)
    fps = int(cfg.get("fps", 30))
    size = resolve_output_size(cfg)
    print(f"OUTPUT SIZE: {size[0]}x{size[1]} (aspect={'16:9' if size[0] > size[1] else '9:16'})")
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

    frames_final = scale_frames(work, plan, actual, expected, fps,
                                allow_partial=args.allow_partial, size=size)
    blackout: list[tuple[int, int]] = []
    if not args.skip_overlays:
        blackout = apply_overlays(work, cfg, frames_final, seg_out, fps, size)
    if not args.skip_captions:
        apply_captions(work, cfg, frames_final, plan, line_out, total, fps,
                       mode=args.caption_mode, blackout_ranges=blackout, size=size)
    encode(work, cfg, fps)
    print("ASSEMBLE DONE")


if __name__ == "__main__":
    main()
