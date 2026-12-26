#!/usr/bin/env python3
"""Validate an In This Town episode directory against the shared asset catalog.

Usage:
  python3 scripts/validate_episode.py <episode_dir> [--catalog PATH] [--json] [--quiet]

Checks catalog/asset presence, episode.json structure, manifest <-> audio/lines_txt
line sync, cast prefix/voice rules, scenes, plan.json, music beds, SFX cues,
Blender character/shot definitions, and scene/shot ID cross-references.

Python standard library only.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")
LINE_SLUG_RE = re.compile(r"^[a-z0-9_]+$")


def _is_num(value) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_vec3(value) -> bool:
    return isinstance(value, list) and len(value) == 3 and all(_is_num(v) for v in value)


def _is_rgb(value) -> bool:
    return _is_vec3(value) and all(0 <= v <= 1 for v in value)


def _is_pos_number(value) -> bool:
    return _is_num(value) and value > 0


def _is_scale(value) -> bool:
    return _is_pos_number(value) or (_is_vec3(value) and all(v > 0 for v in value))


def _resolve_episode_dir(episode_arg, repo_root: Path) -> Path:
    p = Path(episode_arg)
    if p.exists():
        return p.resolve()
    if not p.is_absolute():
        alt = repo_root / p
        if alt.exists():
            return alt.resolve()
    return p.resolve()


def _resolve_catalog(catalog_arg, repo_root: Path) -> Path:
    if not catalog_arg:
        return repo_root / "assets/catalog.json"
    p = Path(catalog_arg)
    if p.is_absolute():
        return p
    if p.exists():
        return p.resolve()
    return (repo_root / p).resolve()


def _pick_cast_key(slug: str, cast_keys):
    """Longest cast-key prefix of slug (matches tools/gen_voice.py pick_cast)."""
    for key in sorted(cast_keys, key=len, reverse=True):
        if slug.startswith(key):
            return key
    return None


def collect_diagnostics(episode_arg, catalog_path=None, repo_root=None):
    """Return a list of diagnostic dicts: {level, code, message}."""
    root = Path(repo_root).resolve() if repo_root is not None else Path(__file__).resolve().parent.parent
    cat_path = _resolve_catalog(catalog_path, root)
    ep_dir = _resolve_episode_dir(episode_arg, root)
    diags = []

    def add(level: str, code: str, message: str) -> None:
        diags.append({"level": level, "code": code, "message": message})

    # ------------------------------------------------------------------ catalog / assets
    catalog = None
    try:
        catalog = json.loads(cat_path.read_text(encoding="utf-8"))
        if not isinstance(catalog, dict):
            raise ValueError("catalog root must be a JSON object")
    except Exception as exc:  # noqa: BLE001
        add("ERROR", "catalog.load", f"cannot load catalog {cat_path}: {exc}")
        catalog = None
    cat = catalog or {}

    if catalog is not None:
        packs = cat.get("packs")
        if not isinstance(packs, dict):
            add("ERROR", "catalog.packs", "catalog is missing a 'packs' object")
        else:
            for pname, pdef in packs.items():
                if not isinstance(pdef, dict) or "file" not in pdef:
                    add("ERROR", "catalog.packs", f"pack '{pname}' is missing a 'file' entry")
                    continue
                rel = pdef.get("file")
                if not isinstance(rel, str) or not (root / rel).exists():
                    add("ERROR", "assets.packs", f"pack '{pname}' file not found: {rel}")

        faces = cat.get("faces")
        if not isinstance(faces, dict):
            add("ERROR", "catalog.faces", "catalog is missing a 'faces' object")
        else:
            face_dir = root / faces.get("dir", "assets/blender/faces")
            colors = faces.get("colors") or []
            exprs = faces.get("expressions") or []
            bandage_colors = faces.get("bandage_colors") or []
            expected = []
            for color in colors:
                for expr in exprs:
                    expected.append(f"{color}_{expr}.png")
            for color in bandage_colors:
                for expr in exprs:
                    expected.append(f"{color}_{expr}_bandage.png")
            for fname in expected:
                if not (face_dir / fname).exists():
                    add("ERROR", "assets.faces", f"missing face texture: {faces.get('dir', 'assets/blender/faces')}/{fname}")

        overlays = cat.get("overlays") or {}
        for rel in overlays.get("previews") or []:
            if not (root / rel).exists():
                add("ERROR", "assets.overlays", f"missing overlay preview: {rel}")

        faces_v2 = cat.get("faces_v2")
        if isinstance(faces_v2, dict):
            layers_rel = str(faces_v2.get("layers_dir") or "assets/blender/faces/layers")
            layers_dir = root / layers_rel
            for state in faces_v2.get("brow_states") or []:
                if not (layers_dir / "base_brows" / f"{state}.png").exists():
                    add("ERROR", "assets.faces_v2", f"missing brow layer: {layers_rel}/base_brows/{state}.png")
            eye_colors = faces_v2.get("eye_colors") or (
                faces.get("colors") if isinstance(faces, dict) else None
            ) or ["dark", "red", "blue", "green", "gold"]
            for color in eye_colors:
                for state in faces_v2.get("eye_states") or []:
                    if not (layers_dir / "eyes" / f"{color}_{state}.png").exists():
                        add("ERROR", "assets.faces_v2", f"missing eye layer: {layers_rel}/eyes/{color}_{state}.png")
            for state in faces_v2.get("mouth_states") or []:
                if not (layers_dir / "mouth" / f"{state}.png").exists():
                    add("ERROR", "assets.faces_v2", f"missing mouth layer: {layers_rel}/mouth/{state}.png")
            for flag in faces_v2.get("fx_flags") or []:
                if not (layers_dir / "fx" / f"{flag}.png").exists():
                    add("ERROR", "assets.faces_v2", f"missing fx layer: {layers_rel}/fx/{flag}.png")
        outfit_dir = root / "assets" / "blender" / "outfits"
        for outfit in cat.get("outfits") or []:
            if isinstance(outfit, str) and not (outfit_dir / f"{outfit}.png").exists():
                add("ERROR", "assets.outfits", f"missing outfit print: assets/blender/outfits/{outfit}.png")

    # ------------------------------------------------------------------ episode.json
    ep_file = ep_dir / "episode.json"
    if not ep_dir.is_dir():
        add("ERROR", "episode.dir", f"episode directory not found: {ep_dir}")
        return diags
    if not ep_file.exists():
        add("ERROR", "episode.json", f"missing episode.json in {ep_dir}")
        return diags
    try:
        data = json.loads(ep_file.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        add("ERROR", "episode.json", f"invalid JSON in episode.json: {exc}")
        return diags
    if not isinstance(data, dict):
        add("ERROR", "episode.json", "episode.json root must be a JSON object")
        return diags

    slug = data.get("slug")
    if not isinstance(slug, str) or not SLUG_RE.match(slug):
        add("ERROR", "episode.slug", f"'slug' must match {SLUG_RE.pattern}; got {slug!r}")
    fps = data.get("fps")
    if not (_is_int(fps) and fps > 0):
        add("ERROR", "episode.fps", f"'fps' must be a positive integer; got {fps!r}")
    if "title" in data:
        if not isinstance(data["title"], str):
            add("ERROR", "episode.title", "'title' must be a string")
    else:
        add("WARN", "episode.title", "missing optional 'title' string")
    if "output_name" in data and not isinstance(data["output_name"], str):
        add("ERROR", "episode.output_name", "'output_name' must be a string")

    # ------------------------------------------------------------------ lines / lines_txt / cast
    txt_dir = ep_dir / "audio" / "lines_txt"
    txt_lines = {}
    if txt_dir.is_dir():
        for tf in sorted(txt_dir.glob("*.txt")):
            lslug = tf.stem
            if not LINE_SLUG_RE.match(lslug):
                add("ERROR", "lines_txt.slug", f"invalid line slug from txt filename: {tf.name}")
            try:
                txt_lines[lslug] = tf.read_text(encoding="utf-8").strip()
            except Exception as exc:  # noqa: BLE001
                add("ERROR", "lines_txt.read", f"cannot read {tf.name}: {exc}")

    manifest_present = "lines" in data
    line_set = {}  # slug -> {"text": str, "speaker": str | None}
    manifest_slugs = set()
    manifest_clean = []  # (slug, stripped_text)

    if manifest_present:
        raw_lines = data.get("lines")
        if not isinstance(raw_lines, list):
            add("ERROR", "lines", "'lines' must be a list")
            raw_lines = []
        seen = set()
        for idx, item in enumerate(raw_lines):
            where = f"lines[{idx}]"
            if not isinstance(item, dict):
                add("ERROR", "lines.item", f"{where} must be an object")
                continue
            lslug = item.get("slug")
            text = item.get("text")
            valid = True
            if not isinstance(lslug, str) or not LINE_SLUG_RE.match(lslug):
                add("ERROR", "lines.slug", f"{where}.slug must match {LINE_SLUG_RE.pattern}; got {lslug!r}")
                valid = False
            elif lslug in seen:
                add("ERROR", "lines.duplicate", f"duplicate line slug '{lslug}'")
                valid = False
            if not isinstance(text, str) or not text.strip():
                add("ERROR", "lines.text", f"{where} ('{lslug}') requires nonempty string 'text'")
                valid = False

            speaker = None
            if "speaker" in item:
                if not isinstance(item["speaker"], str) or not item["speaker"].strip():
                    add("ERROR", "lines.speaker", f"{where} ('{lslug}') 'speaker' must be a nonempty string")
                else:
                    speaker = item["speaker"]
            if "pause_after" in item:
                pa = item["pause_after"]
                if not (_is_num(pa) and pa >= 0):
                    add("ERROR", "lines.pause_after", f"{where} ('{lslug}') 'pause_after' must be a number >= 0")

            if isinstance(lslug, str) and LINE_SLUG_RE.match(lslug) and lslug not in seen:
                seen.add(lslug)
            if valid:
                manifest_slugs.add(lslug)
                manifest_clean.append((lslug, text.strip()))
                line_set[lslug] = {"text": text.strip(), "speaker": speaker}

        # manifest <-> audio/lines_txt sync
        if txt_dir.is_dir():
            for lslug, text in manifest_clean:
                if lslug not in txt_lines:
                    add("ERROR", "lines_txt.missing", f"missing audio/lines_txt/{lslug}.txt for manifest line")
                elif txt_lines[lslug] != text:
                    add(
                        "ERROR",
                        "lines_txt.mismatch",
                        f"audio/lines_txt/{lslug}.txt text does not match manifest 'lines' text",
                    )
            for lslug in sorted(txt_lines):
                if lslug not in manifest_slugs:
                    add("ERROR", "lines_txt.extra", f"audio/lines_txt/{lslug}.txt is not declared in manifest 'lines'")
    else:
        for lslug, text in txt_lines.items():
            line_set[lslug] = {"text": text, "speaker": None}

    cast = data.get("cast")
    cast_present = "cast" in data
    cast_keys = []
    if cast_present:
        if not isinstance(cast, dict):
            add("ERROR", "cast", "'cast' must be an object")
            cast = None
            cast_present = False
        else:
            for key, entry in cast.items():
                if not isinstance(key, str) or not key:
                    add("ERROR", "cast.key", "cast keys must be nonempty strings")
                    continue
                if not LINE_SLUG_RE.match(key):
                    add("WARN", "cast.key", f"cast key '{key}' does not match {LINE_SLUG_RE.pattern}")
                cast_keys.append(key)
                if not isinstance(entry, dict):
                    add("ERROR", "cast.entry", f"cast '{key}' must be an object")
                    continue
                voice = entry.get("voice")
                if not isinstance(voice, str) or not voice.strip():
                    add("ERROR", "cast.voice", f"cast '{key}' requires nonempty string 'voice'")
                if "lang" in entry and not isinstance(entry["lang"], str):
                    add("ERROR", "cast.lang", f"cast '{key}' 'lang' must be a string")
                for num_key in ("speed", "tape"):
                    if num_key in entry and not _is_pos_number(entry[num_key]):
                        add("ERROR", f"cast.{num_key}", f"cast '{key}' '{num_key}' must be a number > 0")
                if "role" in entry and not isinstance(entry["role"], str):
                    add("ERROR", "cast.role", f"cast '{key}' 'role' must be a string")

                tape = entry.get("tape")
                role = entry.get("role")
                is_narrator = key == "narrator" or (
                    isinstance(role, str) and role.strip().lower() == "narrator"
                )
                if is_narrator and _is_pos_number(tape) and abs(tape - 1.30) > 0.005:
                    add(
                        "WARN",
                        "cast.narrator_tape",
                        f"cast '{key}' narrator tape {tape} != 1.30 (fast punchy narrator is 1.30)",
                    )

    if cast_present and cast is not None and not line_set:
        add("ERROR", "lines.empty", "no lines: add manifest lines and/or audio/lines_txt/*.txt")

    if cast_present and cast is not None:
        for lslug, info in line_set.items():
            matched = _pick_cast_key(lslug, cast_keys)
            if matched is None:
                add("ERROR", "cast.prefix", f"line '{lslug}' has no matching cast key prefix in {sorted(cast_keys)}")
                continue
            speaker = info.get("speaker")
            if speaker is not None:
                if speaker not in cast:
                    add("ERROR", "cast.speaker", f"line '{lslug}' speaker '{speaker}' is not a cast key")
                elif speaker != matched:
                    add(
                        "WARN",
                        "cast.speaker",
                        f"line '{lslug}' speaker '{speaker}' != matched cast prefix '{matched}'",
                    )

    # ------------------------------------------------------------------ scenes / plan.json
    scene_ids = None
    scenes_present = "scenes" in data
    if scenes_present:
        scene_ids = set()
        scenes = data.get("scenes")
        if not isinstance(scenes, list):
            add("ERROR", "scenes", "'scenes' must be a list")
            scenes = []
            scene_ids = set()
        referenced = set()
        for idx, scene in enumerate(scenes):
            if not isinstance(scene, dict):
                add("ERROR", "scenes.item", f"scenes[{idx}] must be an object")
                continue
            sid = scene.get("id")
            if not isinstance(sid, str) or not sid:
                add("ERROR", "scenes.id", f"scenes[{idx}] requires nonempty string 'id'")
            elif sid in scene_ids:
                add("ERROR", "scenes.id", f"duplicate scene id '{sid}'")
            else:
                scene_ids.add(sid)
            place = scene.get("place")
            if not isinstance(place, str) or not place:
                add("ERROR", "scenes.place", f"scene '{sid}' requires nonempty string 'place'")
            slines = scene.get("lines")
            if not isinstance(slines, list) or not all(isinstance(s, str) for s in slines):
                add("ERROR", "scenes.lines", f"scene '{sid}' 'lines' must be a list of line slugs")
                continue
            for s in slines:
                referenced.add(s)
                if not line_set:
                    add(
                        "ERROR",
                        "scenes.lines",
                        f"scene '{sid}' references line '{s}' but no lines/manifest detail exists",
                    )
                elif s not in line_set:
                    add("ERROR", "scenes.lines", f"scene '{sid}' references unknown line '{s}'")
        if line_set:
            for s in sorted(line_set):
                if s not in referenced:
                    add("WARN", "scenes.unreferenced", f"line '{s}' is not referenced by any scene")

    # ------------------------------------------------------------------ alert_words / overlays (v2)
    if "alert_words" in data:
        alert_words = data.get("alert_words")
        if not isinstance(alert_words, list) or not all(isinstance(w, str) for w in alert_words):
            add("ERROR", "overlays.alert_words", "'alert_words' must be a list of strings")

    if "overlays" in data:
        overlays_cfg = data.get("overlays")
        default_overlay_types = [
            "charge_bar", "hit_counter", "price_badge", "ranking_card",
            "chapter_tag", "speedlines_radial", "speedlines_horiz", "impact_flash",
        ]
        overlay_types_cat = cat.get("overlay_types") or default_overlay_types
        if not isinstance(overlays_cfg, list):
            add("ERROR", "overlays", "'overlays' must be a list")
        else:
            hud_types = {"charge_bar", "hit_counter", "price_badge", "ranking_card", "chapter_tag"}
            hud_intervals = []
            for oidx, ov in enumerate(overlays_cfg):
                what = f"overlays[{oidx}]"
                if not isinstance(ov, dict):
                    add("ERROR", "overlays.item", f"{what} must be an object")
                    continue
                otype = ov.get("type")
                if not isinstance(otype, str) or not otype.strip():
                    add("ERROR", "overlays.type", f"{what} requires nonempty string 'type'")
                    otype = None
                elif catalog is not None and otype not in overlay_types_cat:
                    add(
                        "ERROR",
                        "overlays.type",
                        f"{what} unknown overlay type '{otype}' (expected {overlay_types_cat})",
                    )
                if "scene" in ov:
                    osc = ov["scene"]
                    if not isinstance(osc, str) or not osc:
                        add("ERROR", "overlays.scene", f"{what} 'scene' must be a nonempty string")
                    elif scene_ids is not None and osc not in scene_ids:
                        add("ERROR", "overlays.scene", f"{what} scene '{osc}' does not exist in scenes")
                for tk in ("t0", "t1", "abs_t0", "abs_t1"):
                    if tk in ov:
                        tv = ov[tk]
                        if not _is_num(tv):
                            add("ERROR", "overlays.time", f"{what} '{tk}' must be numeric")
                        elif tv < 0:
                            add("ERROR", "overlays.time", f"{what} '{tk}' must be >= 0")
                if _is_num(ov.get("t0")) and _is_num(ov.get("t1")) and ov["t1"] < ov["t0"]:
                    add("ERROR", "overlays.time", f"{what} 't1' must be >= 't0'")
                if _is_num(ov.get("abs_t0")) and _is_num(ov.get("abs_t1")) and ov["abs_t1"] < ov["abs_t0"]:
                    add("ERROR", "overlays.time", f"{what} 'abs_t1' must be >= 'abs_t0'")
                for fk in ("start_frame", "end_frame"):
                    if fk in ov and not (_is_int(ov[fk]) and ov[fk] >= 0):
                        add("ERROR", "overlays.frame", f"{what} '{fk}' must be an integer >= 0")
                if _is_int(ov.get("start_frame")) and _is_int(ov.get("end_frame")) and ov["end_frame"] < ov["start_frame"]:
                    add("ERROR", "overlays.frame", f"{what} 'end_frame' must be >= 'start_frame'")
                if "vs_pair" in ov and not isinstance(ov["vs_pair"], bool):
                    add("ERROR", "overlays.vs_pair", f"{what} 'vs_pair' must be boolean")
                if otype in hud_types:
                    a0 = a1 = None
                    if _is_int(ov.get("start_frame")) and _is_int(ov.get("end_frame")):
                        a0, a1 = ov["start_frame"], ov["end_frame"]
                    elif _is_num(ov.get("abs_t0")) and _is_num(ov.get("abs_t1")):
                        a0, a1 = ov["abs_t0"], ov["abs_t1"]
                    elif _is_num(ov.get("t0")) and _is_num(ov.get("t1")):
                        a0, a1 = ov["t0"], ov["t1"]
                    if a0 is not None and a1 is not None:
                        hud_intervals.append(
                            (oidx, otype, ov.get("scene"), a0, a1, bool(ov.get("vs_pair")))
                        )
            for i in range(len(hud_intervals)):
                oi, ti, si, a0, a1, vsi = hud_intervals[i]
                for j in range(i + 1, len(hud_intervals)):
                    oj, tj, sj, b0, b1, vsj = hud_intervals[j]
                    if isinstance(si, str) and isinstance(sj, str) and si != sj:
                        continue
                    if isinstance(a0, int) != isinstance(b0, int):
                        continue
                    if max(a0, b0) < min(a1, b1) and not (vsi and vsj):
                        add(
                            "WARN",
                            "overlays.overlap",
                            f"overlays[{oi}] ({ti}) and overlays[{oj}] ({tj}) have overlapping HUD intervals; set both 'vs_pair': true to allow",
                        )

    plan_path = ep_dir / "plan.json"
    if plan_path.exists():
        try:
            plan = json.loads(plan_path.read_text(encoding="utf-8"))
            if not isinstance(plan, dict):
                raise ValueError("root must be an object")
        except Exception as exc:  # noqa: BLE001
            add("ERROR", "plan.json", f"invalid plan.json: {exc}")
            plan = None
        if isinstance(plan, dict):
            plines = plan.get("lines")
            if not isinstance(plines, dict):
                add("ERROR", "plan.lines", "plan.json 'lines' must be an object")
            else:
                for lslug, win in plines.items():
                    if lslug not in line_set:
                        add("ERROR", "plan.lines", f"plan line '{lslug}' is not in the episode line set")
                    if not isinstance(win, dict):
                        add("ERROR", "plan.lines", f"plan line '{lslug}' timing must be an object")
                    else:
                        for tk in ("g0", "g1"):
                            if tk in win and not _is_num(win[tk]):
                                add("ERROR", "plan.lines", f"plan line '{lslug}' '{tk}' must be numeric")
            pscenes = plan.get("scenes")
            if not isinstance(pscenes, list):
                add("ERROR", "plan.scenes", "plan.json 'scenes' must be an array")
            else:
                for idx, psc in enumerate(pscenes):
                    if not isinstance(psc, dict):
                        add("ERROR", "plan.scenes", f"plan scenes[{idx}] must be an object")
                        continue
                    pid = psc.get("id")
                    if not isinstance(pid, str) or not pid:
                        add("ERROR", "plan.scenes", f"plan scenes[{idx}] requires string 'id'")
                    elif scene_ids is not None and pid not in scene_ids:
                        add("ERROR", "plan.scenes", f"plan scene '{pid}' does not exist in episode scenes")
            ptotal = plan.get("total")
            if not (_is_num(ptotal) and ptotal > 0):
                add("ERROR", "plan.total", "plan.json 'total' must be a number > 0")

    # ------------------------------------------------------------------ beds / sfx_cues
    if "beds" in data:
        beds = data.get("beds")
        if not isinstance(beds, list):
            add("ERROR", "beds", "'beds' must be a list")
        else:
            catalog_beds = cat.get("beds") or []
            for idx, bed in enumerate(beds):
                if not isinstance(bed, dict):
                    add("ERROR", "beds.item", f"beds[{idx}] must be an object")
                    continue
                sc = bed.get("scene")
                if not isinstance(sc, str) or not sc:
                    add("ERROR", "beds.scene", f"beds[{idx}] requires nonempty string 'scene'")
                elif scene_ids is not None and sc not in scene_ids:
                    add("ERROR", "beds.scene", f"beds[{idx}] scene '{sc}' does not exist in scenes")
                elif scene_ids is None:
                    add("WARN", "beds.scene", f"beds[{idx}] scene '{sc}' cannot be verified (no scenes defined)")
                fname = bed.get("file")
                if not isinstance(fname, str) or not fname.strip():
                    add("ERROR", "beds.file", f"beds[{idx}] requires nonempty string 'file'")
                elif catalog is not None:
                    stem = Path(fname).stem
                    local = ep_dir / "audio" / "beds" / fname
                    if stem not in catalog_beds and not local.exists():
                        add(
                            "ERROR",
                            "beds.file",
                            f"beds[{idx}] '{fname}' is not a catalog bed ({catalog_beds}) and not found under audio/beds/",
                        )
                if not _is_num(bed.get("gain_db")):
                    add("ERROR", "beds.gain_db", f"beds[{idx}] 'gain_db' must be numeric")
                if "max_dur" in bed and bed["max_dur"] is not None:
                    if not _is_pos_number(bed["max_dur"]):
                        add("ERROR", "beds.max_dur", f"beds[{idx}] 'max_dur' must be null or a number > 0")

    if "sfx_cues" in data:
        cues = data.get("sfx_cues")
        if not isinstance(cues, list):
            add("ERROR", "sfx_cues", "'sfx_cues' must be a list")
        else:
            allowed_types = cat.get("sfx_cue_types") or []
            catalog_sfx = cat.get("sfx") or []
            for idx, cue in enumerate(cues):
                if not isinstance(cue, dict):
                    add("ERROR", "sfx_cues.item", f"sfx_cues[{idx}] must be an object")
                    continue
                ctype = cue.get("type")
                if ctype not in allowed_types:
                    add("ERROR", "sfx_cues.type", f"sfx_cues[{idx}] type {ctype!r} not in {allowed_types}")
                fname = cue.get("file")
                if not isinstance(fname, str) or not fname.strip():
                    add("ERROR", "sfx_cues.file", f"sfx_cues[{idx}] requires nonempty string 'file'")
                elif catalog is not None:
                    stem = Path(fname).stem
                    local = ep_dir / "audio" / "sfx" / fname
                    if stem not in catalog_sfx and not local.exists():
                        add(
                            "ERROR",
                            "sfx_cues.file",
                            f"sfx_cues[{idx}] '{fname}' is not a catalog sfx ({catalog_sfx}) and not found under audio/sfx/",
                        )
                if not _is_num(cue.get("gain_db")):
                    add("ERROR", "sfx_cues.gain_db", f"sfx_cues[{idx}] 'gain_db' must be numeric")
                if "occ" in cue and not _is_num(cue["occ"]):
                    add("ERROR", "sfx_cues.occ", f"sfx_cues[{idx}] 'occ' must be numeric")
                if "offset" in cue and not _is_num(cue["offset"]):
                    add("ERROR", "sfx_cues.offset", f"sfx_cues[{idx}] 'offset' must be numeric")

                if ctype == "word":
                    lslug = cue.get("slug")
                    word = cue.get("word")
                    if not isinstance(lslug, str) or not lslug:
                        add("ERROR", "sfx_cues.word", f"sfx_cues[{idx}] type=word requires string 'slug'")
                    elif line_set and lslug not in line_set:
                        add("ERROR", "sfx_cues.word", f"sfx_cues[{idx}] slug '{lslug}' is not in the episode line set")
                    if not isinstance(word, str) or not word.strip():
                        add("ERROR", "sfx_cues.word", f"sfx_cues[{idx}] type=word requires nonempty string 'word'")
                    elif isinstance(lslug, str) and lslug in line_set:
                        if word.lower() not in line_set[lslug]["text"].lower():
                            add(
                                "WARN",
                                "sfx_cues.word",
                                f"sfx_cues[{idx}] word '{word}' not found in line '{lslug}' text",
                            )
                elif ctype in ("scene", "scene_end"):
                    sc = cue.get("scene")
                    if not isinstance(sc, str) or not sc:
                        add("ERROR", "sfx_cues.scene", f"sfx_cues[{idx}] type={ctype} requires string 'scene'")
                    elif scene_ids is not None and sc not in scene_ids:
                        add("ERROR", "sfx_cues.scene", f"sfx_cues[{idx}] scene '{sc}' does not exist in scenes")
                    elif scene_ids is None:
                        add("WARN", "sfx_cues.scene", f"sfx_cues[{idx}] scene '{sc}' cannot be verified (no scenes)")
                elif ctype == "local":
                    sc = cue.get("scene")
                    if not isinstance(sc, str) or not sc:
                        add("ERROR", "sfx_cues.local", f"sfx_cues[{idx}] type=local requires string 'scene'")
                    elif scene_ids is not None and sc not in scene_ids:
                        add("ERROR", "sfx_cues.local", f"sfx_cues[{idx}] scene '{sc}' does not exist in scenes")
                    elif scene_ids is None:
                        add("WARN", "sfx_cues.local", f"sfx_cues[{idx}] scene '{sc}' cannot be verified (no scenes)")
                    if not _is_num(cue.get("local_t")):
                        add("ERROR", "sfx_cues.local_t", f"sfx_cues[{idx}] type=local requires numeric 'local_t'")

    # ------------------------------------------------------------------ blender block
    shots_present = False
    shot_ids = set()
    shot_has_duration = {}
    if "blender" in data:
        blender = data.get("blender")
        if not isinstance(blender, dict):
            add("ERROR", "blender", "'blender' must be an object")
            blender = None
        if isinstance(blender, dict):
            resolutions = (cat.get("conventions") or {}).get("resolutions") or {}
            aspect = blender.get("aspect")
            if aspect is not None and catalog is not None:
                if aspect not in resolutions:
                    add("ERROR", "blender.aspect", f"aspect {aspect!r} not in catalog resolutions {list(resolutions)}")

            archetypes = cat.get("archetypes") or {}
            hairs = cat.get("hairs") or []
            accessories_cat = cat.get("accessories") or {}
            color_keys = cat.get("color_keys") or []
            faces_cat = cat.get("faces") or {}
            expressions = faces_cat.get("expressions") or []
            face_colors = faces_cat.get("colors") or []
            faces_v2_cat = cat.get("faces_v2") or {}
            v2_presets = list(faces_v2_cat.get("presets") or [])
            v2_legacy = list(faces_v2_cat.get("legacy_presets") or [])
            allowed_faces = list(expressions)
            for fname in v2_presets + v2_legacy:
                if fname not in allowed_faces:
                    allowed_faces.append(fname)
            tiers_cat = cat.get("tiers") or ["lead", "support", "crowd"]
            outfits_cat = cat.get("outfits") or []
            anims_all = (cat.get("animations") or {}).get("all") or []
            poses_cat = cat.get("poses") or []
            sets_cat = cat.get("sets") or []
            moods_cat = cat.get("moods") or []
            world_props = cat.get("world_props") or []
            vfx_allowed = set(cat.get("vfx") or []) | set(cat.get("props") or [])
            camera_moves = cat.get("camera_moves") or []

            char_ids = set()
            bchars = blender.get("characters")
            if bchars is not None:
                if not isinstance(bchars, dict):
                    add("ERROR", "blender.characters", "'blender.characters' must be an object")
                else:
                    for cid, cdef in bchars.items():
                        if not isinstance(cid, str) or not cid:
                            add("ERROR", "blender.characters", "character ids must be nonempty strings")
                            continue
                        char_ids.add(cid)
                        if not isinstance(cdef, dict):
                            add("ERROR", "blender.characters", f"character '{cid}' must be an object")
                            continue
                        if catalog is not None:
                            arch = cdef.get("archetype")
                            if not isinstance(arch, str) or arch not in archetypes:
                                add(
                                    "ERROR",
                                    "blender.characters",
                                    f"character '{cid}' archetype {arch!r} not in catalog archetypes {list(archetypes)}",
                                )
                        if "hair" in cdef:
                            hair = cdef["hair"]
                            if not isinstance(hair, str) or not hair:
                                add("ERROR", "blender.characters", f"character '{cid}' 'hair' must be a nonempty string")
                            elif hair.startswith("hair_"):
                                if catalog is not None and hair not in hairs:
                                    add(
                                        "ERROR",
                                        "blender.characters",
                                        f"character '{cid}' hair '{hair}' not in catalog hairs {hairs}",
                                    )
                            else:
                                hp = root / "assets" / "blender" / "hair" / hair
                                if not hp.exists():
                                    add(
                                        "ERROR",
                                        "blender.characters",
                                        f"character '{cid}' custom hair file not found: assets/blender/hair/{hair}",
                                    )
                        if "eye_color" in cdef and catalog is not None:
                            if cdef["eye_color"] not in face_colors:
                                add(
                                    "ERROR",
                                    "blender.characters",
                                    f"character '{cid}' eye_color {cdef['eye_color']!r} not in {face_colors}",
                                )
                        if "accessories" in cdef:
                            accs = cdef["accessories"]
                            if not isinstance(accs, list) or not all(isinstance(a, str) for a in accs):
                                add("ERROR", "blender.characters", f"character '{cid}' 'accessories' must be a list of strings")
                            elif catalog is not None:
                                for a in accs:
                                    if a not in accessories_cat:
                                        add(
                                            "ERROR",
                                            "blender.characters",
                                            f"character '{cid}' unknown accessory '{a}'",
                                        )
                        if "colors" in cdef:
                            cols = cdef["colors"]
                            if not isinstance(cols, dict):
                                add("ERROR", "blender.characters", f"character '{cid}' 'colors' must be an object")
                            else:
                                for ck, rgb in cols.items():
                                    if catalog is not None and ck not in color_keys:
                                        add(
                                            "ERROR",
                                            "blender.characters",
                                            f"character '{cid}' unknown color key '{ck}' (expected {color_keys})",
                                        )
                                    if not _is_rgb(rgb):
                                        add(
                                            "ERROR",
                                            "blender.characters",
                                            f"character '{cid}' colors.{ck} must be [r,g,b] within 0..1",
                                        )
                        if "scale" in cdef and not (_is_vec3(cdef["scale"]) and all(v > 0 for v in cdef["scale"])):
                            add("ERROR", "blender.characters", f"character '{cid}' 'scale' must be 3 positive numbers")
                        if "head_scale" in cdef and not _is_pos_number(cdef["head_scale"]):
                            add("ERROR", "blender.characters", f"character '{cid}' 'head_scale' must be > 0")
                        for bk in ("bandage", "hide_lapels"):
                            if bk in cdef and not isinstance(cdef[bk], bool):
                                add("ERROR", "blender.characters", f"character '{cid}' '{bk}' must be boolean")
                        if "tier" in cdef:
                            if not isinstance(cdef["tier"], str) or (catalog is not None and cdef["tier"] not in tiers_cat):
                                add(
                                    "ERROR",
                                    "blender.characters",
                                    f"character '{cid}' invalid tier {cdef['tier']!r} (expected {tiers_cat})",
                                )
                        if "outfit" in cdef:
                            outfit = cdef["outfit"]
                            if not isinstance(outfit, str) or not outfit:
                                add("ERROR", "blender.characters", f"character '{cid}' 'outfit' must be a nonempty string")
                            elif catalog is not None and outfit not in outfits_cat:
                                add(
                                    "ERROR",
                                    "blender.characters",
                                    f"character '{cid}' unknown outfit '{outfit}' (expected {outfits_cat})",
                                )
                        if "short_sleeve" in cdef and not isinstance(cdef["short_sleeve"], bool):
                            add("ERROR", "blender.characters", f"character '{cid}' 'short_sleeve' must be boolean")
                        if "brow_color" in cdef and not _is_rgb(cdef["brow_color"]):
                            add("ERROR", "blender.characters", f"character '{cid}' 'brow_color' must be [r,g,b] within 0..1")
                        if "seat_top_z" in cdef and not (_is_num(cdef["seat_top_z"]) and cdef["seat_top_z"] >= 0):
                            add("ERROR", "blender.characters", f"character '{cid}' 'seat_top_z' must be a number >= 0")
                        for bk in ("auto_ground", "has_shoes"):
                            if bk in cdef and not isinstance(cdef[bk], bool):
                                add("ERROR", "blender.characters", f"character '{cid}' '{bk}' must be boolean")
                        if "air_lift" in cdef and not _is_num(cdef["air_lift"]):
                            add("ERROR", "blender.characters", f"character '{cid}' 'air_lift' must be numeric")

            shots = blender.get("shots")
            if shots is not None:
                if not isinstance(shots, list) or not shots:
                    add("ERROR", "blender.shots", "'blender.shots' must be a nonempty list")
                else:
                    shots_present = True
                    for idx, shot in enumerate(shots):
                        if not isinstance(shot, dict):
                            add("ERROR", "blender.shots", f"blender.shots[{idx}] must be an object")
                            continue
                        sid = shot.get("id")
                        if not isinstance(sid, str) or not sid:
                            add("ERROR", "blender.shots", f"blender.shots[{idx}] requires nonempty string 'id'")
                            label = f"#{idx}"
                        elif sid in shot_ids:
                            add("ERROR", "blender.shots", f"duplicate shot id '{sid}'")
                            label = sid
                        else:
                            shot_ids.add(sid)
                            label = sid
                        shot_has_duration[sid if isinstance(sid, str) and sid else label] = "duration" in shot

                        if "set" in shot:
                            if not isinstance(shot["set"], str):
                                add("ERROR", "blender.shots", f"shot '{label}' 'set' must be a string")
                            elif catalog is not None and shot["set"] not in sets_cat:
                                add(
                                    "ERROR",
                                    "blender.shots",
                                    f"shot '{label}' set '{shot['set']}' not in catalog sets {sets_cat}",
                                )
                        if "mood" in shot:
                            if not isinstance(shot["mood"], str):
                                add("ERROR", "blender.shots", f"shot '{label}' 'mood' must be a string")
                            elif catalog is not None and shot["mood"] not in moods_cat:
                                add(
                                    "ERROR",
                                    "blender.shots",
                                    f"shot '{label}' mood '{shot['mood']}' not in catalog moods {moods_cat}",
                                )
                        if "duration" in shot and not _is_pos_number(shot["duration"]):
                            add("ERROR", "blender.shots", f"shot '{label}' 'duration' must be a number > 0")
                        if "seat_top_z" in shot and not (_is_num(shot["seat_top_z"]) and shot["seat_top_z"] >= 0):
                            add("ERROR", "blender.shots", f"shot '{label}' 'seat_top_z' must be a number >= 0")
                        for gb in ("auto_ground", "has_shoes"):
                            if gb in shot and not isinstance(shot[gb], bool):
                                add("ERROR", "blender.shots", f"shot '{label}' '{gb}' must be boolean")

                        def check_common(obj, what):
                            if "pos" in obj and not _is_vec3(obj["pos"]):
                                add("ERROR", "blender.shots", f"{what} 'pos' must be 3 numbers")
                            if "yaw" in obj and not _is_num(obj["yaw"]):
                                add("ERROR", "blender.shots", f"{what} 'yaw' must be numeric")
                            if "scale" in obj and not _is_scale(obj["scale"]):
                                add("ERROR", "blender.shots", f"{what} 'scale' must be a positive number or 3 positives")
                            if "color" in obj and not _is_rgb(obj["color"]):
                                add("ERROR", "blender.shots", f"{what} 'color' must be 3 numbers within 0..1")

                        if "props" in shot:
                            props = shot["props"]
                            if not isinstance(props, list):
                                add("ERROR", "blender.shots", f"shot '{label}' 'props' must be a list")
                            else:
                                for pidx, prop in enumerate(props):
                                    what = f"shot '{label}' props[{pidx}]"
                                    if not isinstance(prop, dict):
                                        add("ERROR", "blender.shots", f"{what} must be an object")
                                        continue
                                    asset = prop.get("asset")
                                    if not isinstance(asset, str) or not asset:
                                        add("ERROR", "blender.shots", f"{what} requires string 'asset'")
                                    elif catalog is not None:
                                        if asset.startswith("env_"):
                                            if asset not in world_props:
                                                add(
                                                    "ERROR",
                                                    "blender.shots",
                                                    f"{what} unknown env asset '{asset}' (not in catalog world_props)",
                                                )
                                        elif asset not in vfx_allowed:
                                            add(
                                                "ERROR",
                                                "blender.shots",
                                                f"{what} unknown prop asset '{asset}' (not in catalog vfx/props)",
                                            )
                                    check_common(prop, what)

                        if "vfx" in shot:
                            vfx_list = shot["vfx"]
                            if not isinstance(vfx_list, list):
                                add("ERROR", "blender.shots", f"shot '{label}' 'vfx' must be a list")
                            else:
                                for vidx, vfx_item in enumerate(vfx_list):
                                    what = f"shot '{label}' vfx[{vidx}]"
                                    if not isinstance(vfx_item, dict):
                                        add("ERROR", "blender.shots", f"{what} must be an object")
                                        continue
                                    asset = vfx_item.get("asset")
                                    if not isinstance(asset, str) or not asset:
                                        add("ERROR", "blender.shots", f"{what} requires string 'asset'")
                                    elif catalog is not None and asset not in vfx_allowed:
                                        add(
                                            "ERROR",
                                            "blender.shots",
                                            f"{what} unknown vfx asset '{asset}' (not in catalog vfx/props)",
                                        )
                                    if "pos" in vfx_item and not _is_vec3(vfx_item["pos"]):
                                        add("ERROR", "blender.shots", f"{what} 'pos' must be 3 numbers")
                                    if "scale" in vfx_item and not _is_scale(vfx_item["scale"]):
                                        add("ERROR", "blender.shots", f"{what} 'scale' must be positive number or 3 positives")

                        if "characters" in shot:
                            schars = shot["characters"]
                            if not isinstance(schars, list):
                                add("ERROR", "blender.shots", f"shot '{label}' 'characters' must be a list")
                            else:
                                for cidx, ch in enumerate(schars):
                                    what = f"shot '{label}' characters[{cidx}]"
                                    if not isinstance(ch, dict):
                                        add("ERROR", "blender.shots", f"{what} must be an object")
                                        continue
                                    cid = ch.get("id")
                                    if not isinstance(cid, str) or not cid:
                                        add("ERROR", "blender.shots", f"{what} requires string 'id'")
                                    elif cid not in char_ids:
                                        add(
                                            "ERROR",
                                            "blender.shots",
                                            f"{what} character '{cid}' is not defined in blender.characters",
                                        )
                                    if "archetype" in ch and catalog is not None:
                                        if ch["archetype"] not in archetypes:
                                            add(
                                                "ERROR",
                                                "blender.shots",
                                                f"{what} unknown archetype '{ch['archetype']}'",
                                            )
                                    for pk in ("pos", "pos_end"):
                                        if pk in ch and not _is_vec3(ch[pk]):
                                            add("ERROR", "blender.shots", f"{what} '{pk}' must be 3 numbers")
                                    for yk in ("yaw", "yaw_end"):
                                        if yk in ch and not _is_num(ch[yk]):
                                            add("ERROR", "blender.shots", f"{what} '{yk}' must be numeric")
                                    if "face" in ch and catalog is not None:
                                        if not isinstance(ch["face"], str) or ch["face"] not in allowed_faces:
                                            add(
                                                "ERROR",
                                                "blender.shots",
                                                f"{what} face {ch['face']!r} not in catalog expressions/v2 presets {allowed_faces}",
                                            )
                                    if "voice_slug" in ch:
                                        vslug = ch["voice_slug"]
                                        if not isinstance(vslug, str) or not LINE_SLUG_RE.match(vslug):
                                            add(
                                                "ERROR",
                                                "blender.shots",
                                                f"{what} 'voice_slug' must match {LINE_SLUG_RE.pattern}",
                                            )
                                        elif line_set and vslug not in line_set:
                                            add("ERROR", "blender.shots", f"{what} voice_slug '{vslug}' not in episode lines")
                                    if "seat_top_z" in ch and not (_is_num(ch["seat_top_z"]) and ch["seat_top_z"] >= 0):
                                        add("ERROR", "blender.shots", f"{what} 'seat_top_z' must be a number >= 0")
                                    if "air_lift" in ch and not _is_num(ch["air_lift"]):
                                        add("ERROR", "blender.shots", f"{what} 'air_lift' must be numeric")
                                    if "anim" in ch and catalog is not None:
                                        if ch["anim"] not in anims_all:
                                            add(
                                                "ERROR",
                                                "blender.shots",
                                                f"{what} unknown anim '{ch['anim']}' (not in catalog animations.all)",
                                            )
                                    if "anim_speed" in ch and not _is_pos_number(ch["anim_speed"]):
                                        add("ERROR", "blender.shots", f"{what} 'anim_speed' must be > 0")
                                    for pk in ("pose", "pose_end"):
                                        if pk in ch and catalog is not None and ch[pk] not in poses_cat:
                                            add(
                                                "ERROR",
                                                "blender.shots",
                                                f"{what} unknown {pk} '{ch[pk]}' (not in catalog poses)",
                                            )
                                    for bk in ("talking", "auto_blink", "auto_ground", "has_shoes"):
                                        if bk in ch and not isinstance(ch[bk], bool):
                                            add("ERROR", "blender.shots", f"{what} '{bk}' must be boolean")

                        for ckey in ("choreography", "choreo"):
                            if ckey not in shot:
                                continue
                            clist = shot[ckey]
                            if not isinstance(clist, list):
                                add("ERROR", "blender.choreography", f"shot '{label}' '{ckey}' must be a list")
                                continue
                            for ci, item in enumerate(clist):
                                cwhat = f"shot '{label}' {ckey}[{ci}]"
                                if not isinstance(item, dict):
                                    add("ERROR", "blender.choreography", f"{cwhat} must be an object")
                                    continue
                                mtype = item.get("type")
                                if not isinstance(mtype, str) or not mtype:
                                    add("ERROR", "blender.choreography", f"{cwhat} requires nonempty string 'type'")
                                    mtype = None
                                elif catalog is not None:
                                    macros = cat.get("choreography_macros") or [
                                        "power_charge", "beam_cast", "heal_pulse",
                                        "impact_double_flash", "price_reveal", "counter_step",
                                    ]
                                    if mtype not in macros:
                                        add(
                                            "ERROR",
                                            "blender.choreography",
                                            f"{cwhat} unknown choreography macro '{mtype}' (expected {macros})",
                                        )
                                at = item.get("at_frame")
                                if not (_is_int(at) and at >= 0):
                                    add("ERROR", "blender.choreography", f"{cwhat} 'at_frame' must be an integer >= 0")
                                actor = item.get("actor")
                                if mtype in ("power_charge", "beam_cast", "heal_pulse", "impact_double_flash"):
                                    if not isinstance(actor, str) or not actor:
                                        add(
                                            "ERROR",
                                            "blender.choreography",
                                            f"{cwhat} macro '{mtype}' requires string 'actor'",
                                        )
                                    elif char_ids and actor not in char_ids:
                                        add(
                                            "ERROR",
                                            "blender.choreography",
                                            f"{cwhat} actor '{actor}' not defined in blender.characters",
                                        )
                                elif "actor" in item and (not isinstance(actor, str) or not actor):
                                    add("ERROR", "blender.choreography", f"{cwhat} 'actor' must be a nonempty string")
                                if "target" in item and not isinstance(item["target"], str):
                                    add("ERROR", "blender.choreography", f"{cwhat} 'target' must be a string")
                                if "color" in item:
                                    cv = item["color"]
                                    if not ((isinstance(cv, str) and bool(cv)) or _is_rgb(cv)):
                                        add(
                                            "ERROR",
                                            "blender.choreography",
                                            f"{cwhat} 'color' must be a token string or [r,g,b] within 0..1",
                                        )
                                if "values" in item and not isinstance(item["values"], list):
                                    add("ERROR", "blender.choreography", f"{cwhat} 'values' must be a list")
                                for sk in ("text", "label"):
                                    if sk in item and not isinstance(item[sk], str):
                                        add("ERROR", "blender.choreography", f"{cwhat} '{sk}' must be a string")
                                if "duration_frames" in item and not (_is_int(item["duration_frames"]) and item["duration_frames"] > 0):
                                    add(
                                        "ERROR",
                                        "blender.choreography",
                                        f"{cwhat} 'duration_frames' must be a positive integer",
                                    )
                                if "step_frames" in item and not (_is_int(item["step_frames"]) and item["step_frames"] > 0):
                                    add(
                                        "ERROR",
                                        "blender.choreography",
                                        f"{cwhat} 'step_frames' must be a positive integer",
                                    )
                                if "vfx_pos" in item and not _is_vec3(item["vfx_pos"]):
                                    add("ERROR", "blender.choreography", f"{cwhat} 'vfx_pos' must be 3 numbers")

                        for cam_key in ("cam_start", "cam_end"):
                            if cam_key not in shot:
                                continue
                            cam = shot[cam_key]
                            what = f"shot '{label}' {cam_key}"
                            if not isinstance(cam, dict):
                                add("ERROR", "blender.cam", f"{what} must be an object")
                                continue
                            for req in ("pos", "look"):
                                if req not in cam:
                                    add("ERROR", "blender.cam", f"{what} requires '{req}'")
                                elif not _is_vec3(cam[req]):
                                    add("ERROR", "blender.cam", f"{what} '{req}' must be 3 numbers")
                            if "lens" in cam:
                                lens = cam["lens"]
                                if not _is_pos_number(lens):
                                    add("ERROR", "blender.cam", f"{what} 'lens' must be a number > 0")
                                elif not (18 <= lens <= 120):
                                    add("WARN", "blender.cam", f"{what} lens {lens} outside 18..120")
                            if "fstop" in cam:
                                fstop = cam["fstop"]
                                if not (_is_num(fstop) and fstop >= 0):
                                    add("ERROR", "blender.cam", f"{what} 'fstop' must be numeric >= 0")

                        if "cam_move" in shot:
                            cm = shot["cam_move"]
                            if catalog is not None and cm not in camera_moves:
                                add(
                                    "ERROR",
                                    "blender.shots",
                                    f"shot '{label}' unknown cam_move '{cm}' (expected {camera_moves})",
                                )
                        if "cam_end" in shot and "cam_move" in shot:
                            add(
                                "WARN",
                                "blender.cam",
                                f"shot '{label}' has both cam_end and cam_move; cam_end overrides cam_move",
                            )

    # ------------------------------------------------------------------ scene/shot cross-check
    if scene_ids is not None and shots_present:
        for sid in sorted(scene_ids):
            if sid not in shot_ids:
                add("WARN", "blender.shots", f"scene '{sid}' has no matching Blender shot id")
        for sid in sorted(shot_ids):
            if sid not in scene_ids and not shot_has_duration.get(sid, False):
                add("WARN", "blender.shots", f"shot '{sid}' has no matching scene id and no 'duration'")

    return diags


def validate(episode_dir, catalog_path=None, repo_root=None):
    """Return (errors, warnings) as lists of formatted strings."""
    diags = collect_diagnostics(episode_dir, catalog_path=catalog_path, repo_root=repo_root)
    errors = [f"[{d['code']}] {d['message']}" for d in diags if d["level"] == "ERROR"]
    warnings = [f"[{d['code']}] {d['message']}" for d in diags if d["level"] == "WARN"]
    return errors, warnings


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Validate an In This Town episode directory.")
    parser.add_argument("episode_dir", help="Episode directory (path relative to cwd or repo root)")
    parser.add_argument("--catalog", default=None, help="Path to assets/catalog.json (default: repo catalog)")
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON")
    parser.add_argument("--quiet", action="store_true", help="Suppress human-readable output")
    args = parser.parse_args(argv)

    repo_root = Path(__file__).resolve().parent.parent
    ep_dir = _resolve_episode_dir(args.episode_dir, repo_root)
    diags = collect_diagnostics(ep_dir, catalog_path=args.catalog, repo_root=repo_root)
    errors = [d for d in diags if d["level"] == "ERROR"]
    warnings = [d for d in diags if d["level"] == "WARN"]
    ok = len(errors) == 0

    ep_name = ep_dir.name
    ep_json = ep_dir / "episode.json"
    if ep_json.exists():
        try:
            loaded = json.loads(ep_json.read_text(encoding="utf-8"))
            if isinstance(loaded, dict) and isinstance(loaded.get("slug"), str) and loaded["slug"]:
                ep_name = loaded["slug"]
        except Exception:  # noqa: BLE001
            pass

    summary = f"{len(errors)} errors, {len(warnings)} warnings"
    if args.json:
        payload = {
            "ok": ok,
            "episode": ep_name,
            "errors": [f"[{d['code']}] {d['message']}" for d in errors],
            "warnings": [f"[{d['code']}] {d['message']}" for d in warnings],
            "summary": summary,
        }
        print(json.dumps(payload, indent=2))
    elif not args.quiet:
        for d in diags:
            print(f"{d['level']} [{d['code']}]: {d['message']}")
        status = "OK  " if ok else "FAIL"
        print(f"{status} {ep_name}  ({summary})")

    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
