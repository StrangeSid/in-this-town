#!/usr/bin/env python3
"""Scaffold a new In This Town episode from templates/.

Usage:
  python3 scripts/new_episode.py <slug> [--title TITLE] [--parent episodes] [--fps 30] [--force]

Copies templates/episode.json, templates/script.md, templates/shot_card.md into
<parent>/<slug>/, customizes episode.json (slug/title/output_name/fps), rewrites
script.md placeholders, and writes audio/lines_txt/<line_slug>.txt for every
manifest line. Python standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
SCRIPT_TITLE_PLACEHOLDER = '# Script Sheet — "In This Town" episode'
SLUG_PLACEHOLDER = "| Episode / slug | ______ |"
SCRIPT_LINK_REWRITES = [
    ("](../docs/", "](../../docs/"),
    ("](script_template.md)", "](../../templates/script_template.md)"),
    ("](shot_card.md)", "](../../templates/shot_card.md)"),
    ("](plan_example.json)", "](../../templates/plan_example.json)"),
]


def rewrite_script_links(text: str) -> str:
    """Rewrite templates/ relative links for placement at episodes/<slug>/script.md."""
    for old, new in SCRIPT_LINK_REWRITES:
        text = text.replace(old, new)
    return text


def scaffold(slug, title=None, parent="episodes", fps=30, force=False, repo_root=None):
    """Create <parent>/<slug>/ from templates and return list of created Paths."""
    if not isinstance(slug, str) or not SLUG_RE.match(slug):
        raise ValueError(f"slug must match {SLUG_RE.pattern}; got {slug!r}")
    if not isinstance(fps, int) or isinstance(fps, bool) or fps <= 0:
        raise ValueError(f"fps must be a positive integer; got {fps!r}")
    if title is None:
        title = "In This Town: " + slug
    if not isinstance(title, str) or not title.strip():
        raise ValueError("title must be a nonempty string")

    root = Path(repo_root).resolve() if repo_root is not None else Path(__file__).resolve().parent.parent
    templates = root / "templates"
    ep_template = templates / "episode.json"
    script_template = templates / "script.md"
    shot_template = templates / "shot_card.md"
    for tf in (ep_template, script_template, shot_template):
        if not tf.exists():
            raise FileNotFoundError(f"missing template: {tf}")

    parent_path = Path(parent)
    base = parent_path if parent_path.is_absolute() else root / parent_path
    target = base / slug

    if target.exists() and not force:
        raise FileExistsError(f"episode directory already exists: {target} (use --force to overwrite)")

    target.mkdir(parents=True, exist_ok=True)
    created = []

    # episode.json
    ep = json.loads(ep_template.read_text(encoding="utf-8"))
    ep["slug"] = slug
    ep["title"] = title
    ep["output_name"] = f"{slug}.mp4"
    ep["fps"] = fps
    ep_path = target / "episode.json"
    ep_path.write_text(json.dumps(ep, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    created.append(ep_path)

    # script.md (best-effort title rewrite + episode-depth link rewrite)
    script_text = script_template.read_text(encoding="utf-8")
    script_text = script_text.replace(SCRIPT_TITLE_PLACEHOLDER, f'# Script Sheet — "{title}"')
    script_text = script_text.replace(SLUG_PLACEHOLDER, f"| Episode / slug | {slug} |")
    script_text = rewrite_script_links(script_text)
    script_path = target / "script.md"
    script_path.write_text(script_text, encoding="utf-8")
    created.append(script_path)

    # shot_card.md
    shot_path = target / "shot_card.md"
    shot_path.write_text(shot_template.read_text(encoding="utf-8"), encoding="utf-8")
    created.append(shot_path)

    # audio/lines_txt/<line_slug>.txt
    lines_dir = target / "audio" / "lines_txt"
    lines_dir.mkdir(parents=True, exist_ok=True)
    manifest_lines = ep.get("lines") if isinstance(ep.get("lines"), list) else []
    for item in manifest_lines:
        if not isinstance(item, dict):
            continue
        lslug = item.get("slug")
        text = item.get("text")
        if not isinstance(lslug, str) or not isinstance(text, str):
            continue
        line_path = lines_dir / f"{lslug}.txt"
        line_path.write_text(text + "\n", encoding="utf-8")
        created.append(line_path)

    return created


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Scaffold a new In This Town episode from templates.")
    parser.add_argument("slug", help="Episode slug (e.g. 02-my-rule)")
    parser.add_argument("--title", default=None, help="Episode title (default: 'In This Town: <slug>')")
    parser.add_argument("--parent", default="episodes", help="Parent directory (relative to repo root or absolute)")
    parser.add_argument("--fps", type=int, default=30, help="Frame rate (default 30)")
    parser.add_argument("--force", action="store_true", help="Overwrite existing episode directory")
    args = parser.parse_args(argv)

    root = Path(__file__).resolve().parent.parent
    try:
        created = scaffold(
            args.slug,
            title=args.title,
            parent=args.parent,
            fps=args.fps,
            force=args.force,
            repo_root=root,
        )
    except (ValueError, FileExistsError, FileNotFoundError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    target = created[0].parent
    try:
        rel = target.relative_to(root)
    except ValueError:
        rel = target
    print(f"Created episode at {target}")
    for p in created:
        try:
            shown = p.relative_to(root)
        except ValueError:
            shown = p
        print(f"  {shown}")
    print("")
    print("Next steps:")
    print(f"  python3 scripts/validate_episode.py {rel}")
    print(f"  python3 scripts/beat_check.py {rel}")
    print(f"  make validate EPISODE={rel}")
    print(f"  make beat EPISODE={rel}")
    print(f"  .venv/bin/python tools/gen_voice.py --work {rel}   # after editing lines/cast")
    print(f"  make voice EPISODE={rel}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
