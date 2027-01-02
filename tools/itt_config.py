#!/usr/bin/env python3
"""Shared path and episode.json loader for In This Town pipeline tools."""
import json, os, pathlib

for _p in ("/opt/homebrew/bin", "/usr/local/bin"):
    if os.path.isdir(_p) and _p not in os.environ.get("PATH", "").split(os.pathsep):
        os.environ["PATH"] = _p + os.pathsep + os.environ.get("PATH", "")

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_WORK = ROOT / "episodes" / "01-mini-tear-tax"


def resolve_work(work_arg=None) -> pathlib.Path:
    """Resolve episode dir from CLI --work, ITT_WORK env, ROBUX_WORK env, or default Ep1."""
    raw = work_arg or os.environ.get("ITT_WORK") or os.environ.get("ROBUX_WORK")
    if not raw:
        return DEFAULT_WORK
    p = pathlib.Path(raw)
    if not p.is_absolute():
        p = (ROOT / p).resolve()
    return p


def load_episode(work: pathlib.Path) -> dict:
    """Load <work>/episode.json."""
    cfg_path = work / "episode.json"
    if not cfg_path.exists():
        raise FileNotFoundError(
            f"Missing {cfg_path}. Copy templates/episode.json "
            "into your episode folder and customize it."
        )
    return json.loads(cfg_path.read_text())


def resolve_place_file(work: pathlib.Path, rel_or_abs: str) -> pathlib.Path:
    """Resolve a place Luau file relative to work dir first, then repo root."""
    p = pathlib.Path(rel_or_abs)
    if p.is_absolute():
        return p
    if (work / p).exists():
        return work / p
    return ROOT / p
