#!/usr/bin/env python3
"""Synthesize royalty-free music beds + meme SFX pack into <work>/audio/{beds,sfx}/*.wav.

48kHz mono 16-bit WAVs. Full-length piano beds sized to plan.total; mood beds sized to
plan.total (or specific Ep1 scene lengths when present).

Usage: .venv/bin/python tools/gen_audio.py [--work episodes/02-<slug>]
"""
import argparse, json, pathlib, sys, wave
import numpy as np

sys.path.insert(0, str(pathlib.Path(__file__).parent))
from itt_config import resolve_work

SR = 48000
rng = np.random.default_rng(7)


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12.0)


def write_wav(path, buf):
    path.parent.mkdir(parents=True, exist_ok=True)
    data = (np.clip(buf, -1, 1) * 32767).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data.tobytes())
    print("WROTE", path, f"{len(buf) / SR:.2f}s")


def lp(buf, k):
    if k <= 1:
        return buf
    return np.convolve(buf, np.ones(k) / k, mode="same")


def add_tone(buf, t0, dur, freq, amp, kind="pluck", tau=0.35, vibrato=0.0, detune_end=1.0):
    i0 = int(t0 * SR)
    n = int(dur * SR)
    if i0 >= len(buf):
        return
    n = min(n, len(buf) - i0)
    t = np.arange(n) / SR
    f = freq(t) if callable(freq) else np.full(n, float(freq))
    if detune_end != 1.0:
        f = f * np.linspace(1.0, detune_end, n)
    if vibrato:
        f = f * (1 + vibrato * np.sin(2 * np.pi * 5.0 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    if kind == "sine":
        sig = np.sin(ph)
        env = np.minimum(1, t / 0.01) * np.exp(-t / max(tau, 0.05))
    elif kind == "pluck":
        sig = (np.sin(ph) + 0.55 * np.sin(2 * ph) + 0.28 * np.sin(3 * ph) + 0.12 * np.sin(4 * ph)) / 1.95
        env = np.exp(-t / tau)
    elif kind == "saw":
        sig = sum(np.sin(k * ph) / k for k in range(1, 9)) / 1.8
        env = np.minimum(1, t / 0.25) * np.minimum(1, np.maximum(0, (dur - t)) / 0.25) * np.exp(-t / (tau * 4))
    elif kind == "square":
        sig = np.sign(np.sin(ph)) * 0.8
        env = np.exp(-t / tau)
    elif kind == "tri":
        sig = np.sin(ph) + 0.12 * np.sin(3 * ph) - 0.03 * np.sin(5 * ph)
        env = np.minimum(1, t / 0.02) * np.exp(-t / tau)
    elif kind == "organ":
        sig = (np.sin(ph) + 0.4 * np.sin(2 * ph) + 0.15 * np.sin(3 * ph)) / 1.55
        env = np.minimum(1, t / 0.03) * np.minimum(1, np.maximum(0, (dur - t)) / 0.06)
    else:
        raise ValueError(kind)
    buf[i0 : i0 + n] += amp * env * sig


def add_noise(buf, t0, dur, amp, lp_k=1, hp=False, attack=0.005, decay_tau=None):
    i0 = int(t0 * SR)
    n = int(dur * SR)
    if i0 >= len(buf):
        return
    n = min(n, len(buf) - i0)
    t = np.arange(n) / SR
    sig = rng.standard_normal(n)
    if hp:
        sig = np.diff(sig, prepend=0)
    sig = lp(sig, lp_k)
    env = np.minimum(1, t / attack)
    if decay_tau:
        env *= np.exp(-t / decay_tau)
    buf[i0 : i0 + n] += amp * env * sig


def piano_bed(total, step, amp, progression, bass_amp=0.10):
    buf = np.zeros(int(total * SR) + SR)
    arp = [0, 1, 2, 1, 0, 1, 2, 3]
    accents = [1.0, 0.55, 0.8, 0.55, 0.9, 0.55, 0.8, 0.7]
    bar = step * 8
    for b in range(int(total / bar) + 1):
        root, tones = progression[b % len(progression)]
        add_tone(buf, b * bar, bar * 0.9, midi(root - 12), bass_amp, "sine", tau=bar)
        for i, ti in enumerate(arp):
            note = root + tones[min(ti, len(tones) - 1)]
            add_tone(buf, b * bar + i * step, step * 2.2, midi(note), amp * accents[i], "pluck", tau=0.85)
    return buf[: int(total * SR)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=None, help="Episode directory (default: ITT_WORK or ROBUX_WORK or Ep1)")
    args = ap.parse_args()

    work = resolve_work(args.work)
    plan = json.loads((work / "plan.json").read_text())
    seg = {s["id"]: s for s in plan["scenes"]}
    total = float(plan["total"])

    def seg_dur(sid, fallback=None):
        if sid in seg:
            return seg[sid]["g1"] - seg[sid]["g0"] + 1.0
        return fallback if fallback is not None else min(total + 1.0, 30.0)

    beds = work / "audio/beds"

    # Full-length piano beds
    prog = [(57, [0, 4, 7, 12]), (53, [0, 4, 7, 12]), (48, [4, 7, 12, 16]), (55, [0, 4, 7, 11])]
    write_wav(beds / "bed_numbers.wav", piano_bed(total + 1.0, 0.38, 0.20, prog))
    prog2 = [(57, [0, 7, 12]), (52, [0, 4, 7]), (53, [0, 4, 7]), (48, [4, 7, 12])]
    write_wav(beds / "bed_piano_soft.wav", piano_bed(total + 1.0, 0.55, 0.16, prog2, bass_amp=0.08))

    # Ukulele detuning
    dur = seg_dur("S2")
    buf = np.zeros(int(dur * SR) + SR)
    chords = [60, 55, 57, 53]
    t, ci = 0.1, 0
    while t < dur - 0.6:
        root = chords[ci % 4]
        for j, off in enumerate([0, 4, 7, 12]):
            add_tone(buf, t + j * 0.035, 0.45, midi(root + off), 0.16, "square", tau=0.16, detune_end=1 - 0.055 * (t / dur))
        t += 0.52
        ci += 1
    write_wav(beds / "bed_ukulele.wav", buf[: int(dur * SR)])

    # Sad violin pad
    dur = seg_dur("S3")
    buf = np.zeros(int(dur * SR) + SR)
    notes = [57, 62, 64, 57, 57, 62, 64, 69]
    for i in range(int(dur / 1.5) + 1):
        n = notes[i % len(notes)]
        add_tone(buf, i * 1.5 + 0.05, 1.7, midi(n), 0.13, "saw", tau=1.2, vibrato=0.006)
        add_tone(buf, i * 1.5 + 0.05, 1.7, midi(n) * 2, 0.045, "saw", tau=1.2, vibrato=0.006)
    write_wav(beds / "bed_violin.wav", lp(buf, 9)[: int(dur * SR)])

    # Documentary drone
    dur = seg_dur("S4")
    buf = np.zeros(int(dur * SR) + SR)
    tt = np.arange(len(buf)) / SR
    buf += 0.16 * np.sin(2 * np.pi * 55 * tt) * (0.8 + 0.2 * np.sin(2 * np.pi * 0.13 * tt))
    buf += 0.13 * np.sin(2 * np.pi * 58.27 * tt)
    buf += 0.05 * np.sin(2 * np.pi * 110 * tt)
    write_wav(beds / "bed_drone.wav", buf[: int(dur * SR)])

    # Organ (public-domain Happy Birthday)
    dur = seg_dur("S5")
    buf = np.zeros(int(dur * SR) + SR)
    mel = [
        (67, 0.75), (67, 0.25), (69, 1), (67, 1), (72, 1), (71, 2),
        (67, 0.75), (67, 0.25), (69, 1), (67, 1), (74, 1), (72, 2),
        (67, 0.75), (67, 0.25), (79, 1), (76, 1), (72, 1), (71, 1), (69, 2),
        (77, 0.75), (77, 0.25), (76, 1), (72, 1), (74, 1), (72, 2),
    ]
    beat, t = 0.42, 0.15
    while t < dur - 4:
        for n, d in mel:
            add_tone(buf, t, d * beat * 0.95, midi(n), 0.20, "organ")
            t += d * beat
        t += 0.4
    write_wav(beds / "bed_organ.wav", buf[: int(dur * SR)])

    # Club bass + organ stab
    dur = seg_dur("S7")
    buf = np.zeros(int(dur * SR) + SR)
    bpm_step = 60 / 124
    bassline = [45, 45, 48, 45, 50, 45, 48, 43]
    t, i = 0.05, 0
    while t < dur - 0.5:
        add_tone(buf, t, 0.22, lambda x: 120 * np.exp(-x * 22) + 44, 0.55, "sine", tau=0.1)
        add_tone(buf, t + bpm_step / 2, 0.3, midi(bassline[i % 8]), 0.30, "sine", tau=0.3)
        if i % 4 == 2:
            for off in (0, 4, 7):
                add_tone(buf, t, 0.5, midi(69 + off), 0.07, "organ")
        t += bpm_step
        i += 1
    write_wav(beds / "bed_club.wav", buf[: int(dur * SR)])

    # Orchestral riser pad
    dur = seg_dur("S9")
    buf = np.zeros(int(dur * SR) + SR)
    for k, root in enumerate([57, 60, 62, 64]):
        for off in (0, 4, 7):
            add_tone(buf, k * (dur / 4), dur / 4 + 0.4, midi(root + off), 0.055, "saw", tau=2.5, vibrato=0.004)
    write_wav(beds / "bed_riser.wav", (lp(buf, 9) * np.linspace(0.35, 1.0, len(buf)))[: int(dur * SR)])

    # Cheerful jingle
    dur = seg_dur("S12", fallback=5.0)
    buf = np.zeros(int(dur * SR) + SR)
    for i, n in enumerate([72, 76, 79, 84, 79, 84]):
        add_tone(buf, 0.1 + i * 0.16, 0.5, midi(n), 0.22, "pluck", tau=0.3)
    write_wav(beds / "bed_jingle.wav", buf[: int(dur * SR)])

    # ================= SFX =================
    S = work / "audio/sfx"

    def sfx(name, total_s, fn):
        buf = np.zeros(int(total_s * SR) + SR // 2)
        fn(buf)
        write_wav(S / f"{name}.wav", buf[: int(total_s * SR)])

    sfx("boom", 0.85, lambda b: (
        add_tone(b, 0, 0.8, lambda x: 34 + 62 * np.exp(-x * 6), 0.95, "sine", tau=0.4),
        add_tone(b, 0, 0.8, lambda x: 20 + 30 * np.exp(-x * 6), 0.4, "sine", tau=0.4),
    ))
    sfx("scratch", 0.45, lambda b: (
        add_noise(b, 0, 0.4, 0.5, lp_k=6, attack=0.01, decay_tau=0.25),
        add_noise(b, 0.02, 0.3, 0.35, lp_k=2, hp=True, attack=0.01, decay_tau=0.15),
    ))

    def f_ching(b):
        for f in (1567, 2093, 2637):
            add_tone(b, 0.06, 0.5, f, 0.20, "sine", tau=0.14)
        add_noise(b, 0, 0.12, 0.22, lp_k=20, attack=0.003, decay_tau=0.06)
    sfx("ching", 0.6, f_ching)

    sfx("drop", 1.0, lambda b: add_tone(b, 0, 0.95, lambda x: 30 + 145 * np.exp(-x * 3.2), 0.85, "sine", tau=0.55))
    sfx("sniff", 0.22, lambda b: add_noise(b, 0, 0.18, 0.45, lp_k=4, hp=True, attack=0.03, decay_tau=0.1))
    sfx("squeak", 0.32, lambda b: add_tone(b, 0, 0.28, lambda x: np.where(x < 0.14, 800 + 500 * (x / 0.14), 1500 - 850 * ((x - 0.14) / 0.14)), 0.28, "sine", tau=0.3))
    sfx("puppy", 0.42, lambda b: add_tone(b, 0, 0.3, lambda x: np.where(x > 0.16, 1150 + 650 * ((x - 0.16) / 0.09), np.where(x < 0.09, 1150 + 650 * (x / 0.09), 1800 - 500 * ((x - 0.09) / 0.09))), 0.24, "sine", tau=0.3))

    def f_oof(b):
        n = int(0.34 * SR)
        t = np.arange(n) / SR
        ph = 2 * np.pi * np.cumsum(165 - 80 * (t / 0.34)) / SR
        sig = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.2 * np.sin(3 * ph)) / 1.7 * np.exp(-t / 0.22)
        b[:n] += 0.7 * sig[::-1].copy()
    sfx("oof_rev", 0.38, f_oof)

    def f_dial(b):
        tt = np.arange(int(1.7 * SR)) / SR
        sig = (np.sin(2 * np.pi * 350 * tt) + np.sin(2 * np.pi * 440 * tt)) * 0.16 * np.minimum(1, np.maximum(0, (1.7 - tt)) / 0.35)
        b[: len(sig)] += sig
    sfx("dial", 1.75, f_dial)

    def f_siren(b):
        tt = np.arange(int(2.6 * SR)) / SR
        f = np.where((tt // 0.24) % 2 == 0, 720, 960)
        sig = lp(np.sign(np.sin(2 * np.pi * np.cumsum(f) / SR)) * 0.10, 30) * np.minimum(1, np.maximum(0, (2.6 - tt)) / 0.4)
        b[: len(sig)] += sig
    sfx("siren", 2.65, f_siren)

    def f_shatter(b):
        add_noise(b, 0, 0.1, 0.5, lp_k=2, hp=True, attack=0.002, decay_tau=0.05)
        for i, f in enumerate([3200, 4100, 2800, 4700, 3600, 5100]):
            add_tone(b, i * 0.045, 0.3, f, 0.16, "sine", tau=0.09)
    sfx("shatter", 0.55, f_shatter)

    def f_rip(b):
        n0 = rng.standard_normal(int(0.3 * SR))
        sig = np.zeros_like(n0)
        acc = 0.0
        for i, v in enumerate(n0):
            acc += (1 / (2 + 38 * (i / len(n0)))) * (v - acc)
            sig[i] = acc * 6
        b[: len(sig)] += 0.5 * sig * np.minimum(1, np.exp(-np.arange(len(sig)) / SR / 0.3))
    sfx("rip", 0.34, f_rip)

    sfx("gasp", 0.5, lambda b: add_noise(b, 0, 0.45, 0.42, lp_k=24, attack=0.16, decay_tau=0.18))
    print("GEN_AUDIO_DONE")


if __name__ == "__main__":
    main()
