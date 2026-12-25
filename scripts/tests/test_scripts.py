#!/usr/bin/env python3
"""Unit tests for In This Town tooling scripts (stdlib only).

Run from repo root:
  python3 -m unittest discover -s scripts/tests -v
"""
from __future__ import annotations

import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_DIR = REPO_ROOT / "scripts"
CATALOG_PATH = REPO_ROOT / "assets" / "catalog.json"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import beat_check  # noqa: E402
import new_episode  # noqa: E402
import validate_episode  # noqa: E402


def _load_catalog():
    return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))


def _copy_example(tmp_dir: str, name: str = "01-mini-tear-tax") -> Path:
    dst = Path(tmp_dir) / name
    shutil.copytree(REPO_ROOT / "episodes" / name, dst)
    return dst


def _mutate_episode_json(ep_dir: Path, fn):
    ep_path = ep_dir / "episode.json"
    data = json.loads(ep_path.read_text(encoding="utf-8"))
    fn(data)
    ep_path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


class CatalogAssetsTest(unittest.TestCase):
    def test_catalog_blend_packs_exist(self):
        cat = _load_catalog()
        packs = cat["packs"]
        self.assertEqual(len(packs), 4)
        for name, pdef in packs.items():
            path = REPO_ROOT / pdef["file"]
            self.assertTrue(path.exists(), f"missing {name} pack: {path}")
        blend_files = sorted((REPO_ROOT / "assets" / "blender").glob("*.blend"))
        self.assertEqual(len(blend_files), 4)

    def test_face_textures_exist(self):
        cat = _load_catalog()
        faces = cat["faces"]
        face_dir = REPO_ROOT / faces["dir"]
        expected = []
        for color in faces["colors"]:
            for expr in faces["expressions"]:
                expected.append(f"{color}_{expr}.png")
        for color in faces["bandage_colors"]:
            for expr in faces["expressions"]:
                expected.append(f"{color}_{expr}_bandage.png")
        self.assertEqual(len(expected), 90)
        missing = [f for f in expected if not (face_dir / f).exists()]
        self.assertEqual(missing, [], f"missing faces: {missing}")

    def test_catalog_counts_and_derived_lists(self):
        cat = _load_catalog()
        anims = cat["animations"]
        expected_all = sorted(list(anims["loop"].keys()) + list(anims["oneshot"]))
        self.assertEqual(anims["all"], expected_all)
        self.assertEqual(len(anims["loop"]), 13)
        self.assertEqual(len(anims["oneshot"]), 7)
        self.assertEqual(len(anims["all"]), 20)
        self.assertEqual(len(cat["world_props"]), 21)
        self.assertEqual(len(cat["sets"]), 7)
        self.assertEqual(len(cat["archetypes"]), 8)
        self.assertEqual(len(cat["accessories"]), 10)
        self.assertEqual(len(cat["beds"]), 9)
        self.assertEqual(len(cat["sfx"]), 13)
        self.assertEqual(len(cat["faces"]["colors"]), 5)
        self.assertEqual(len(cat["faces"]["expressions"]), 15)
        for rel in cat["overlays"]["previews"]:
            self.assertTrue((REPO_ROOT / rel).exists(), f"missing overlay preview: {rel}")


class ValidateExamplesTest(unittest.TestCase):
    def test_examples_have_zero_errors(self):
        examples = [
            "episodes/00-asset-catalog",
            "episodes/00-anim-showcase",
            "episodes/01-mini-tear-tax",
            "episodes/_template",
        ]
        for rel in examples:
            with self.subTest(rel=rel):
                errors, warnings = validate_episode.validate(REPO_ROOT / rel, CATALOG_PATH, REPO_ROOT)
                self.assertEqual(errors, [], f"{rel} errors: {errors}")

    def test_story_episode_and_template_have_zero_warnings(self):
        for rel in ("episodes/01-mini-tear-tax", "episodes/_template"):
            with self.subTest(rel=rel):
                errors, warnings = validate_episode.validate(REPO_ROOT / rel, CATALOG_PATH, REPO_ROOT)
                self.assertEqual(errors, [])
                self.assertEqual(warnings, [], f"{rel} warnings: {warnings}")

    def test_showcase_examples_warn_only_on_16_9(self):
        for rel in ("episodes/00-asset-catalog", "episodes/00-anim-showcase"):
            with self.subTest(rel=rel):
                errors, warnings = validate_episode.validate(REPO_ROOT / rel, CATALOG_PATH, REPO_ROOT)
                self.assertEqual(errors, [])
                self.assertEqual(len(warnings), 1)
                self.assertIn("16:9", warnings[0])


class ValidateNegativeTest(unittest.TestCase):
    def test_unknown_anim_is_error(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(ep, lambda d: d["blender"]["shots"][0]["characters"][1].__setitem__("anim", "moonwalk"))
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(errors)
            self.assertTrue(any("moonwalk" in e for e in errors), errors)

    def test_unknown_set_is_error(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(ep, lambda d: d["blender"]["shots"][0].__setitem__("set", "set_moon"))
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(errors)
            self.assertTrue(any("set_moon" in e for e in errors), errors)

    def test_bad_cast_prefix_is_error(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)

            def mutate(data):
                data["lines"].append({
                    "slug": "orphan_01_line",
                    "speaker": "narrator",
                    "text": "Nobody owns this voice.",
                })

            _mutate_episode_json(ep, mutate)
            (ep / "audio" / "lines_txt" / "orphan_01_line.txt").write_text(
                "Nobody owns this voice.\n", encoding="utf-8"
            )
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(errors)
            self.assertTrue(any("orphan_01_line" in e for e in errors), errors)

    def test_out_of_sync_lines_txt_is_error(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            txt = ep / "audio" / "lines_txt" / "narrator_01_hook.txt"
            txt.write_text("My teacher fell.\n", encoding="utf-8")
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(errors)
            self.assertTrue(any("narrator_01_hook" in e for e in errors), errors)

    def test_missing_lines_txt_is_error(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            (ep / "audio" / "lines_txt" / "hero_18_morning.txt").unlink()
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(errors)
            self.assertTrue(any("hero_18_morning" in e for e in errors), errors)

    def test_unknown_archetype_is_error(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(ep, lambda d: d["blender"]["characters"]["hero"].__setitem__("archetype", "alien"))
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(errors)
            self.assertTrue(any("alien" in e for e in errors), errors)


class BeatCheckTest(unittest.TestCase):
    def test_reference_episode_passes_clean(self):
        report = beat_check.check_episode(REPO_ROOT / "episodes" / "01-mini-tear-tax", strict=True)
        self.assertTrue(report["ok"], report)
        statuses = [c["status"] for c in report["checks"]]
        self.assertNotIn("FAIL", statuses)
        self.assertNotIn("WARN", statuses)
        self.assertEqual(report["metrics"]["lines"], 18)
        self.assertGreaterEqual(report["metrics"]["total_words"], 121)
        self.assertLessEqual(report["metrics"]["total_words"], 127)
        self.assertLess(report["metrics"]["est_runtime_s"], 90.9)

    def test_rule_after_line_two_warns_and_long_words_fails(self):
        with tempfile.TemporaryDirectory() as td:
            ep = Path(td) / "99-long"
            (ep / "audio" / "lines_txt").mkdir(parents=True)
            ep_json = {"slug": "99-long", "fps": 30, "lines": [
                {"slug": "narrator_01", "text": "My teacher sank."},
                {"slug": "narrator_02", "text": "One sorry, one brick."},
                {"slug": "narrator_03", "text": "In this town, rules apply."},
            ]}
            (ep / "episode.json").write_text(json.dumps(ep_json), encoding="utf-8")
            report = beat_check.check_episode(ep, repo_root=REPO_ROOT)
            by_name = {c["name"]: c for c in report["checks"]}
            self.assertEqual(by_name["RULE"]["status"], "WARN")
            self.assertEqual(by_name["G1_WORDS"]["status"], "PASS")
            self.assertTrue(report["ok"])


class ScaffoldTest(unittest.TestCase):
    def test_scaffold_creates_template_files_and_validates(self):
        with tempfile.TemporaryDirectory() as td:
            created = new_episode.scaffold(
                "99-test-ep",
                "In This Town: Test",
                parent=td,
                fps=30,
                force=False,
                repo_root=REPO_ROOT,
            )
            target = Path(td) / "99-test-ep"
            self.assertTrue((target / "episode.json").exists())
            script_path = target / "script.md"
            self.assertTrue(script_path.exists())
            script_text = script_path.read_text(encoding="utf-8")
            self.assertIn("../../docs/story-format.md", script_text)
            self.assertIn("../../templates/script_template.md", script_text)
            self.assertIn("../../templates/shot_card.md", script_text)
            self.assertIn("../../templates/plan_example.json", script_text)
            self.assertNotIn("](../docs/", script_text)
            self.assertTrue((target / "shot_card.md").exists())

            ep = json.loads((target / "episode.json").read_text(encoding="utf-8"))
            self.assertEqual(ep["slug"], "99-test-ep")
            self.assertEqual(ep["title"], "In This Town: Test")
            self.assertEqual(ep["output_name"], "99-test-ep.mp4")
            self.assertEqual(ep["fps"], 30)

            created_paths = {Path(p).resolve() for p in created}
            for line in ep["lines"]:
                txt = target / "audio" / "lines_txt" / f"{line['slug']}.txt"
                self.assertTrue(txt.exists(), f"missing {txt}")
                self.assertEqual(txt.read_text(encoding="utf-8").strip(), line["text"].strip())
                self.assertIn(txt.resolve(), created_paths)

            errors, warnings = validate_episode.validate(target, CATALOG_PATH, REPO_ROOT)
            self.assertEqual(errors, [])
            self.assertEqual(warnings, [])

    def test_scaffold_default_title_and_guards(self):
        with tempfile.TemporaryDirectory() as td:
            new_episode.scaffold("99-default", None, parent=td, repo_root=REPO_ROOT)
            ep = json.loads((Path(td) / "99-default" / "episode.json").read_text(encoding="utf-8"))
            self.assertEqual(ep["title"], "In This Town: 99-default")

            with self.assertRaises(FileExistsError):
                new_episode.scaffold("99-default", None, parent=td, repo_root=REPO_ROOT)
            with self.assertRaises(ValueError):
                new_episode.scaffold("Bad_Slug", None, parent=td, repo_root=REPO_ROOT)

    def test_scaffold_force_overwrites(self):
        with tempfile.TemporaryDirectory() as td:
            new_episode.scaffold("99-force", "First", parent=td, repo_root=REPO_ROOT)
            new_episode.scaffold("99-force", "Second", parent=td, force=True, repo_root=REPO_ROOT)
            ep = json.loads((Path(td) / "99-force" / "episode.json").read_text(encoding="utf-8"))
            self.assertEqual(ep["title"], "Second")


class SchemaFilesTest(unittest.TestCase):
    def test_markdown_links_resolve(self):
        for rel in (
            "episodes/_template/script.md",
            "episodes/01-mini-tear-tax/script.md",
            "episodes/01-mini-tear-tax/README.md",
            "episodes/README.md",
        ):
            md = REPO_ROOT / rel
            text = md.read_text(encoding="utf-8")
            if rel == "episodes/_template/script.md":
                self.assertIn("../../docs/story-format.md", text)
                self.assertIn("../../templates/script_template.md", text)
                self.assertIn("../../templates/shot_card.md", text)
                self.assertIn("../../templates/plan_example.json", text)
                self.assertNotIn("](../docs/", text)
            links = re.findall(r"(?<!!)\[[^\]]*\]\(([^)]+)\)", text)
            for link in links:
                if link.startswith(("http://", "https://", "mailto:", "#")):
                    continue
                path_part = link.split("#", 1)[0]
                if not path_part:
                    continue
                resolved = (md.parent / path_part).resolve()
                self.assertTrue(resolved.exists(), f"broken link in {rel}: {link}")

    def test_schemas_and_plan_example_parse(self):
        for rel in (
            "schemas/episode.schema.json",
            "schemas/plan.schema.json",
            "templates/plan_example.json",
        ):
            with self.subTest(rel=rel):
                data = json.loads((REPO_ROOT / rel).read_text(encoding="utf-8"))
                self.assertIsInstance(data, dict)
        plan = json.loads((REPO_ROOT / "templates" / "plan_example.json").read_text(encoding="utf-8"))
        self.assertIn("lines", plan)
        self.assertIn("scenes", plan)
        self.assertGreater(plan["total"], 0)


if __name__ == "__main__":
    unittest.main()
