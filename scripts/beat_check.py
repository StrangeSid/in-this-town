#!/usr/bin/env python3
"""Story-beat / pacing checker for an In This Town episode.

Usage:
  python3 scripts/beat_check.py <episode_dir> [--json] [--strict]

Collects lines from episode.json["lines"] when present, otherwise from
audio/lines_txt/*.txt sorted by filename. Word count uses [A-Za-z0-9']+.

Checks:
  G1_WORDS     FAIL if total words > 400
  G1_RUNTIME   FAIL if estimated runtime (words / 4.4) > 90.9 s
  RULE         FAIL if no line contains "in this town"; WARN if first after line 2
  LINE_LENGTH  WARN if median > 9 or max > 16 words
  LAST_LINE    WARN if last line > 12 words
  QUOTES       WARN if quoted lines > 6 or > 25% of lines
  NOW          WARN if no line starts with/contains "Now"
  BANNED       WARN if banned phrase found

Exit 1 if any FAIL (or any WARN with --strict). Python standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
from pathlib import Path

WORD_RE = re.compile(r"[A-Za-z0-9']+")
RULE_RE = re.compile(r"in this town", re.IGNORECASE)
NOW_RE = re.compile(r"(?:^|\s)now\b", re.IGNORECASE)
BANNED_PHRASES = [
    "like and subscribe",
    "follow for",
    "follow me",
    "part two",
    "part 2",
    "new power",
]
WPM = 264.0
WORDS_PER_SECOND = 4.4
MAX_WORDS = 400
MAX_RUNTIME = 90.9


def _resolve_episode_dir(episode_arg, repo_root: Path) -> Path:
    p = Path(episode_arg)
    if p.exists():
        return p.resolve()
    if not p.is_absolute():
        alt = repo_root / p
        if alt.exists():
            return alt.resolve()
    return p.resolve()


def collect_lines(episode_dir: Path, data=None):
    """Return list of (slug, text) from manifest lines or audio/lines_txt."""
    if data is None:
        ep_file = episode_dir / "episode.json"
        data = json.loads(ep_file.read_text(encoding="utf-8"))
    if "lines" in data:
        raw = data.get("lines")
        lines = []
        if isinstance(raw, list):
            for item in raw:
                if isinstance(item, dict):
                    slug = item.get("slug")
                    text = item.get("text")
                    if isinstance(slug, str) and isinstance(text, str):
                        lines.append((slug, text))
        return lines
    txt_dir = episode_dir / "audio" / "lines_txt"
    lines = []
    if txt_dir.is_dir():
        for tf in sorted(txt_dir.glob("*.txt")):
            lines.append((tf.stem, tf.read_text(encoding="utf-8").strip()))
    return lines


def check_episode(episode_arg, repo_root=None, strict: bool = False):
    """Return a report dict: {ok, episode, metrics, checks}."""
    root = Path(repo_root).resolve() if repo_root is not None else Path(__file__).resolve().parent.parent
    ep_dir = _resolve_episode_dir(episode_arg, root)
    ep_file = ep_dir / "episode.json"
    data = {}
    load_error = None
    if ep_file.exists():
        try:
            loaded = json.loads(ep_file.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data = loaded
            else:
                load_error = "episode.json root must be a JSON object"
        except Exception as exc:  # noqa: BLE001
            load_error = f"invalid JSON in episode.json: {exc}"
    else:
        load_error = f"missing episode.json in {ep_dir}"

    episode_name = data.get("slug") if isinstance(data.get("slug"), str) and data.get("slug") else ep_dir.name
    lines = collect_lines(ep_dir, data) if load_error is None else []

    texts = [text for _, text in lines]
    word_counts = [len(WORD_RE.findall(text)) for text in texts]
    total_words = sum(word_counts)
    est_runtime = total_words / WORDS_PER_SECOND
    median_words = float(statistics.median(word_counts)) if word_counts else 0.0
    max_words = max(word_counts) if word_counts else 0
    last_line_words = word_counts[-1] if word_counts else 0
    quoted_count = sum(1 for text in texts if '"' in text)
    quoted_ratio = (quoted_count / len(lines)) if lines else 0.0

    first_rule_line = None
    for idx, text in enumerate(texts, start=1):
        if RULE_RE.search(text):
            first_rule_line = idx
            break
    now_line_index = None
    for idx, text in enumerate(texts, start=1):
        if NOW_RE.search(text):
            now_line_index = idx
            break
    joined_lower = " ".join(texts).lower()
    banned_hits = [phrase for phrase in BANNED_PHRASES if phrase in joined_lower]

    metrics = {
        "lines": len(lines),
        "total_words": total_words,
        "est_runtime_s": round(est_runtime, 2),
        "wpm": WPM,
        "words_per_line": word_counts,
        "median_words_per_line": median_words,
        "max_words_per_line": max_words,
        "quoted_lines": quoted_count,
        "quoted_ratio": round(quoted_ratio, 4),
        "first_rule_line": first_rule_line,
        "now_line": now_line_index,
        "last_line_words": last_line_words,
        "banned_hits": banned_hits,
    }

    checks = []

    def add(name: str, status: str, detail: str) -> None:
        checks.append({"name": name, "status": status, "detail": detail})

    if load_error is not None:
        add("EPISODE", "FAIL", load_error)

    # G1_WORDS
    if total_words > MAX_WORDS:
        add("G1_WORDS", "FAIL", f"{total_words} words > {MAX_WORDS}")
    else:
        add("G1_WORDS", "PASS", f"{total_words} words <= {MAX_WORDS}")

    # G1_RUNTIME
    if est_runtime > MAX_RUNTIME:
        add("G1_RUNTIME", "FAIL", f"est {est_runtime:.2f}s > {MAX_RUNTIME}s @264 wpm")
    else:
        add("G1_RUNTIME", "PASS", f"est {est_runtime:.2f}s <= {MAX_RUNTIME}s @264 wpm")

    # RULE
    if first_rule_line is None:
        add("RULE", "FAIL", 'no line contains "in this town"')
    elif first_rule_line > 2:
        add("RULE", "WARN", f'"in this town" first heard at line {first_rule_line} (after line 2)')
    else:
        add("RULE", "PASS", f'"in this town" first heard at line {first_rule_line} (<= line 2)')

    # LINE_LENGTH
    if median_words > 9 or max_words > 16:
        add(
            "LINE_LENGTH",
            "WARN",
            f"median {median_words:g} words/line (<= 9), max {max_words} (<= 16)",
        )
    else:
        add("LINE_LENGTH", "PASS", f"median {median_words:g} words/line, max {max_words}")

    # LAST_LINE
    if last_line_words > 12:
        add("LAST_LINE", "WARN", f"last line has {last_line_words} words (> 12)")
    else:
        add("LAST_LINE", "PASS", f"last line has {last_line_words} words (<= 12)")

    # QUOTES
    if quoted_count > 6 or quoted_ratio > 0.25:
        add(
            "QUOTES",
            "WARN",
            f"{quoted_count} quoted lines ({quoted_ratio:.0%}) exceeds >6 or >25%",
        )
    else:
        add("QUOTES", "PASS", f"{quoted_count} quoted lines ({quoted_ratio:.0%})")

    # NOW
    if now_line_index is None:
        add("NOW", "WARN", 'no "Now" line found')
    else:
        add("NOW", "PASS", f'"Now" line at line {now_line_index}')

    # BANNED
    if banned_hits:
        add("BANNED", "WARN", f"banned phrase(s): {', '.join(banned_hits)}")
    else:
        add("BANNED", "PASS", "no banned phrases")

    fail_count = sum(1 for c in checks if c["status"] == "FAIL")
    warn_count = sum(1 for c in checks if c["status"] == "WARN")
    ok = fail_count == 0 and (warn_count == 0 if strict else True)

    return {
        "ok": ok,
        "episode": episode_name,
        "metrics": metrics,
        "checks": checks,
        "strict": strict,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Story beat / pacing checks for an episode.")
    parser.add_argument("episode_dir", help="Episode directory (path relative to cwd or repo root)")
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON")
    parser.add_argument("--strict", action="store_true", help="Treat WARN as failure (exit 1)")
    args = parser.parse_args(argv)

    report = check_episode(args.episode_dir, strict=args.strict)
    checks = report["checks"]
    metrics = report["metrics"]
    pass_count = sum(1 for c in checks if c["status"] == "PASS")
    warn_count = sum(1 for c in checks if c["status"] == "WARN")
    fail_count = sum(1 for c in checks if c["status"] == "FAIL")

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        for c in checks:
            print(f"{c['status']:4s} {c['name']}: {c['detail']}")
        status = "PASS" if report["ok"] else "FAIL"
        print(
            f"{status} {report['episode']}  "
            f"{metrics['lines']} lines · {metrics['total_words']} words · "
            f"est {metrics['est_runtime_s']:.2f}s @264wpm  "
            f"({pass_count} pass, {warn_count} warn, {fail_count} fail)"
        )
    return 0 if report["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
