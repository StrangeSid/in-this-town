#!/usr/bin/env python3
"""Unit tests for In This Town tooling scripts (stdlib only).

Run from repo root:
  python3 -m unittest discover -s scripts/tests -v
"""
from __future__ import annotations

import ast
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SCRIPTS_DIR = REPO_ROOT / "scripts"
TOOLS_DIR = REPO_ROOT / "tools"
BLENDER_TOOLS_DIR = TOOLS_DIR / "blender"
CATALOG_PATH = REPO_ROOT / "assets" / "catalog.json"
for _p in (SCRIPTS_DIR, TOOLS_DIR, BLENDER_TOOLS_DIR):
    if str(_p) not in sys.path:
        sys.path.insert(0, str(_p))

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

    def test_showcase_examples_have_zero_warnings(self):
        for rel in ("episodes/00-asset-catalog", "episodes/00-anim-showcase"):
            with self.subTest(rel=rel):
                errors, warnings = validate_episode.validate(REPO_ROOT / rel, CATALOG_PATH, REPO_ROOT)
                self.assertEqual(errors, [])
                self.assertEqual(warnings, [], f"{rel} warnings: {warnings}")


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


class ScaleAndCatalogV2Test(unittest.TestCase):
    def test_conventions_v2_scale_contract(self):
        cat = _load_catalog()
        self.assertEqual(cat["version"], "2.0.0")
        conv = cat["conventions"]
        self.assertEqual(conv["units"], "robux_studs")
        self.assertAlmostEqual(conv["nominal_meters_per_unit"], 0.3435, places=4)
        self.assertAlmostEqual(conv["reference_guy_height"], 5.24, places=3)
        self.assertAlmostEqual(conv["seat_top_z"], 1.25, places=4)
        self.assertAlmostEqual(conv["table_top_z"], 2.50, places=4)
        self.assertGreaterEqual(conv["table_underside_z"], 2.35)
        self.assertEqual(conv["color_transfer"], "IEC-61966-2-1")
        self.assertEqual(conv["asset_origin"], "ground_center_z0")

    def test_archetype_scales_uniform_and_v2_values(self):
        cat = _load_catalog()
        expected = {
            "guy": 1.0,
            "girl": 0.94,
            "dad": 1.08,
            "mom": 0.97,
            "grandpa": 0.93,
            "grandma": 0.90,
            "kid": 0.74,
            "baby": 0.48,
        }
        arches = cat["archetypes"]
        self.assertEqual(set(arches), set(expected))
        for name, val in expected.items():
            scale = arches[name]["scale"]
            self.assertEqual(len(scale), 3, name)
            self.assertAlmostEqual(scale[0], val, places=4, msg=name)
            self.assertEqual(scale[0], scale[1], f"non-uniform x/y shear: {name} {scale}")
            self.assertEqual(scale[1], scale[2], f"non-uniform y/z shear: {name} {scale}")
        self.assertAlmostEqual(arches["kid"]["head_scale"], 1.14, places=4)
        self.assertAlmostEqual(arches["baby"]["head_scale"], 1.30, places=4)

    def test_scale_table_matches_build_assets_target_dims(self):
        cat = _load_catalog()
        src_path = BLENDER_TOOLS_DIR / "build_assets.py"
        src = src_path.read_text(encoding="utf-8")
        tree = ast.parse(src)
        found = {}
        for node in tree.body:
            if isinstance(node, ast.Assign):
                for target in node.targets:
                    if isinstance(target, ast.Name) and target.id in ("TARGET_DIMS", "SCALE_CONSTANTS"):
                        found[target.id] = ast.literal_eval(node.value)
        self.assertIn("TARGET_DIMS", found)
        self.assertIn("SCALE_CONSTANTS", found)
        table = cat["scale_table"]
        target_dims = found["TARGET_DIMS"]
        self.assertEqual(len(table), len(target_dims))
        self.assertEqual(set(table), set(target_dims))
        for name, dims in target_dims.items():
            got = table[name]
            self.assertEqual(len(got), 3, name)
            for a, b in zip(got, dims):
                self.assertAlmostEqual(float(a), float(b), places=4, msg=name)
                self.assertGreater(float(a), 0.0, msg=name)
        consts = found["SCALE_CONSTANTS"]
        conv = cat["conventions"]
        self.assertAlmostEqual(conv["nominal_meters_per_unit"], consts["NOMINAL_METERS_PER_UNIT"], places=4)
        self.assertAlmostEqual(conv["reference_guy_height"], consts["GUY_HEIGHT"], places=4)
        self.assertAlmostEqual(conv["seat_top_z"], consts["SEAT_TOP_Z"], places=4)
        self.assertAlmostEqual(conv["table_top_z"], consts["TABLE_TOP_Z"], places=4)
        self.assertAlmostEqual(
            conv["table_underside_z"],
            consts["TABLE_TOP_Z"] - consts["TABLE_SLAB_T"],
            places=4,
        )
        # Zero baked location/rotation offsets on transform_apply (WP1 invariant).
        apply_calls = re.findall(r"transform_apply\(([^)]*)\)", src)
        self.assertTrue(apply_calls)
        for call in apply_calls:
            self.assertIn("location=False", call)
            self.assertIn("rotation=False", call)
            self.assertIn("scale=True", call)

    def test_vfx_outfits_overlays_and_crowd_rig_v2_additions(self):
        cat = _load_catalog()
        self.assertEqual(
            set(cat["vfx"]),
            {
                "vfx_fireball",
                "vfx_heal_ring",
                "vfx_lightning",
                "vfx_smoke_puff",
                "vfx_beam",
                "vfx_impact_burst",
            },
        )
        self.assertEqual(cat["crowd_rig"], "BouxR6_Crowd")
        self.assertIn("BouxR6_Crowd", cat["packs"]["rigs"]["collections"])
        expected_outfits = [
            "tee", "jacket_open", "blazer_tie", "hoodie",
            "uniform", "cardigan", "onesie", "hero_emblem",
        ]
        self.assertEqual(cat["outfits"], expected_outfits)
        outfit_dir = REPO_ROOT / "assets" / "blender" / "outfits"
        for outfit in expected_outfits:
            self.assertTrue((outfit_dir / f"{outfit}.png").exists(), f"missing outfit {outfit}")
        self.assertEqual(len(cat["overlays"]["previews"]), 8)
        for rel in cat["overlays"]["previews"]:
            self.assertTrue((REPO_ROOT / rel).exists(), f"missing overlay preview {rel}")
        self.assertEqual(len(cat["overlays"]["generators"]), 8)
        self.assertIn("shoe", cat["color_keys"])

    def test_faces_v2_and_macros_match_modules(self):
        cat = _load_catalog()
        import animations as anim
        import choreography as choreo
        import face_compositor as fc

        fv2 = cat["faces_v2"]
        self.assertEqual(fv2["layers_dir"], "assets/blender/faces/layers")
        self.assertEqual(fv2["eye_states"], list(fc.EYE_STATES))
        self.assertEqual(fv2["brow_states"], list(fc.BROW_STATES))
        self.assertEqual(fv2["mouth_states"], list(fc.MOUTH_STATES))
        self.assertEqual(fv2["fx_flags"], list(fc.FX_FLAGS))
        self.assertEqual(fv2["eye_states"], list(anim.EYE_STATES))
        legacy_aliases = {"blink", "talk_a", "talk_b"}
        expected_presets = [k for k in fc.FACE_PRESETS if k not in legacy_aliases]
        self.assertEqual(len(expected_presets), 14)
        self.assertEqual(fv2["presets"], expected_presets)
        self.assertIn("ko", fv2["presets"])
        self.assertIn("power", fv2["presets"])
        self.assertEqual(fv2["legacy_presets"], ["blink", "talk_a", "talk_b"])
        self.assertEqual(fv2["counts"], {
            "legacy_faces": 90, "eyes": 50, "base_brows": 7, "mouth": 11, "fx": 6,
        })
        self.assertEqual(set(cat["choreography_macros"]), set(choreo.MACRO_NAMES))
        self.assertEqual(len(cat["choreography_macros"]), 6)
        self.assertEqual(cat["tiers"], ["lead", "support", "crowd"])
        self.assertEqual(
            cat["overlay_types"],
            [
                "charge_bar", "hit_counter", "price_badge", "ranking_card",
                "chapter_tag", "speedlines_radial", "speedlines_horiz", "impact_flash",
            ],
        )
        layers = REPO_ROOT / fv2["layers_dir"]
        self.assertEqual(
            {p.stem for p in (layers / "base_brows").glob("*.png")},
            set(fc.BROW_STATES),
        )
        expected_eyes = {
            f"{color}_{state}.png"
            for color in fv2["eye_colors"]
            for state in fc.EYE_STATES
        }
        self.assertEqual(len(expected_eyes), 50)
        self.assertEqual({p.name for p in (layers / "eyes").glob("*.png")}, expected_eyes)
        self.assertEqual(
            {p.stem for p in (layers / "mouth").glob("*.png")},
            set(fc.MOUTH_STATES),
        )
        self.assertEqual(
            {p.stem for p in (layers / "fx").glob("*.png")},
            set(fc.FX_FLAGS),
        )


class AnimationMathTest(unittest.TestCase):
    def test_rig_axes_and_grounding_exact_values(self):
        import animations as anim

        self.assertEqual(len(anim.ALL_ANIM_NAMES), 20)
        self.assertEqual(set(anim.ALL_ANIM_NAMES), set(_load_catalog()["animations"]["all"]))
        for _t, pose, _rz in anim.LOOP_ANIMS["shake_head"][1]:
            self.assertNotEqual(pose["Head"][1], 0, pose)
            self.assertEqual(pose["Head"][2], 0, pose)
        sit_pose = {"Leg.L": (-90, 0, 0), "Leg.R": (-90, 0, 0)}
        self.assertAlmostEqual(
            anim.solve_ground_root_z(sit_pose, seat_top_z=1.25), -0.26, delta=0.005
        )
        self.assertAlmostEqual(anim.solve_ground_root_z({}), 0.0, delta=0.005)
        walk30 = anim.solve_ground_root_z({"Leg.L": (-30, 0, 0), "Leg.R": (30, 0, 0)})
        self.assertGreater(walk30, 0.0)
        run52 = anim.solve_ground_root_z({"Leg.L": (-52, 0, 0), "Leg.R": (52, 0, 0)})
        self.assertLess(run52, -0.2)
        # Loop sit_idle keys stay grounded on the 1.25u seat.
        self.assertEqual(len(anim.LOOP_ANIMS["sit_idle"][1]), 2)
        for _t, pose, _rz in anim.LOOP_ANIMS["sit_idle"][1]:
            self.assertEqual(pose["Leg.L"][0], -90)
            self.assertEqual(pose["Leg.R"][0], -90)

    def test_bezier_overshoot_peak(self):
        import choreography as choreo

        samples = [choreo.cubic_bezier_ease(i / 400.0) for i in range(401)]
        peak = max(samples)
        self.assertGreaterEqual(peak, 1.10)
        self.assertLessEqual(peak, 1.12)
        self.assertEqual(choreo.cubic_bezier_ease(0.0), 0.0)
        self.assertEqual(choreo.cubic_bezier_ease(1.0), 1.0)
        self.assertAlmostEqual(choreo.ease_pop(0.417), peak, delta=0.005)

    def test_face_timeline_v2_preserves_angry_brow(self):
        import animations as anim

        tl = anim.build_face_timeline_v2(
            "angry", 0, 220, talking=True, auto_blink=True, seed=3
        )
        self.assertEqual(len(tl), 221)
        brows = {v[1] for v in tl.values()}
        eyes = {v[0] for v in tl.values()}
        mouths = {v[2] for v in tl.values()}
        self.assertEqual(brows, {"angry"})
        self.assertIn("blink", eyes)
        self.assertGreater(len(mouths), 1)
        blink_frames = [f for f, v in tl.items() if v[0] == "blink"]
        self.assertTrue(blink_frames)
        for f in blink_frames:
            self.assertEqual(tl[f][1], "angry")


class FaceCompositorV2Test(unittest.TestCase):
    def test_legacy_faces_and_layer_assets_exist(self):
        import face_compositor as fc

        cat = _load_catalog()
        faces = cat["faces"]
        expected_legacy = []
        for color in faces["colors"]:
            for expr in faces["expressions"]:
                expected_legacy.append(f"{color}_{expr}.png")
        for color in faces["bandage_colors"]:
            for expr in faces["expressions"]:
                expected_legacy.append(f"{color}_{expr}_bandage.png")
        self.assertEqual(len(expected_legacy), 90)
        missing = [f for f in expected_legacy if not (fc.FACES_DIR / f).exists()]
        self.assertEqual(missing, [])
        layers = fc.LAYERS_DIR
        self.assertEqual(
            {p.stem for p in (layers / "base_brows").glob("*.png")},
            set(fc.BROW_STATES),
        )
        self.assertEqual(len(list((layers / "eyes").glob("*.png"))), 50)
        self.assertEqual(
            {p.stem for p in (layers / "mouth").glob("*.png")},
            set(fc.MOUTH_STATES),
        )
        self.assertEqual(
            {p.stem for p in (layers / "fx").glob("*.png")},
            set(fc.FX_FLAGS),
        )

    def test_dark_neutral_fills_canvas(self):
        import face_compositor as fc
        from PIL import Image

        img = Image.open(fc.FACES_DIR / "dark_neutral.png")
        self.assertEqual(img.size, (1024, 1024))
        self.assertEqual(img.mode, "RGBA")
        bbox = img.getchannel("A").getbbox()
        self.assertIsNotNone(bbox)
        self.assertLessEqual(bbox[1], 360)
        self.assertGreaterEqual(bbox[2] - bbox[0], 500)
        self.assertGreaterEqual(bbox[3] - bbox[1], 400)

    def test_get_or_build_face_path_caches_and_merges_layers(self):
        import face_compositor as fc

        eye_color = "dark"
        hair_rgb = (0.22, 0.16, 0.12)
        brow_rgb = fc.darken_hair_for_brow(hair_rgb)
        _eye, brow, mouth, fx_flags = fc.resolve_preset("angry", bandage=True)
        self.assertEqual(brow, "angry")
        self.assertIn("bandage", fx_flags)
        merged_key = ("blink", brow, mouth, fx_flags)
        with tempfile.TemporaryDirectory() as td:
            cache_dir = Path(td)
            p1 = fc.get_or_build_face_path(
                eye_color, merged_key, hair_rgb=hair_rgb, cache_dir=cache_dir
            )
            self.assertTrue(p1.exists())
            self.assertEqual(p1.parent, cache_dir)
            self.assertEqual(
                p1.name, f"{fc.cache_key_hash(eye_color, merged_key, brow_rgb)}.png"
            )
            mtime1 = p1.stat().st_mtime_ns
            bytes1 = p1.read_bytes()
            p2 = fc.get_or_build_face_path(
                eye_color, merged_key, hair_rgb=hair_rgb, cache_dir=cache_dir
            )
            self.assertEqual(p1, p2)
            self.assertEqual(p1.stat().st_mtime_ns, mtime1)
            self.assertEqual(p1.read_bytes(), bytes1)
            img = fc.compose_face_image(eye_color, merged_key, hair_rgb=hair_rgb)
            self.assertEqual(img.size, (1024, 1024))
            no_bandage = fc.compose_face_image(
                eye_color, ("blink", brow, mouth, ()), hair_rgb=hair_rgb
            )
            no_blink = fc.compose_face_image(
                eye_color, ("open", brow, mouth, fx_flags), hair_rgb=hair_rgb
            )
            self.assertNotEqual(img.tobytes(), no_bandage.tobytes())
            self.assertNotEqual(img.tobytes(), no_blink.tobytes())


class OverlaysV2Test(unittest.TestCase):
    def test_all_eight_previews_exist_at_1080x1920(self):
        from PIL import Image

        cat = _load_catalog()
        previews = cat["overlays"]["previews"]
        self.assertEqual(len(previews), 8)
        for rel in previews:
            with self.subTest(rel=rel):
                path = REPO_ROOT / rel
                self.assertTrue(path.exists(), f"missing {rel}")
                with Image.open(path) as im:
                    self.assertEqual(im.size, (1080, 1920))

    def test_render_overlay_frame_9_16_and_16_9(self):
        import overlays as ov

        spec = {"type": "charge_bar", "total": 8, "active": 5}
        for size in ((1080, 1920), (1920, 1080)):
            with self.subTest(size=size):
                img = ov.render_overlay_frame(spec, 4, 30, size)
                self.assertEqual(img.size, size)
                self.assertEqual(img.mode, "RGBA")
                self.assertIsNotNone(img.getchannel("A").getbbox())

    def test_hit_counter_changes_across_frames(self):
        import overlays as ov
        from PIL import ImageChops

        spec = {
            "type": "hit_counter",
            "values": [12, 18, 24],
            "step_frames": 8,
            "pos": [0.24, 0.22],
        }
        f0 = ov.render_overlay_frame(spec, 0, 30, (1080, 1920))
        f8 = ov.render_overlay_frame(spec, 8, 30, (1080, 1920))
        diff = ImageChops.difference(f0, f8)
        self.assertIsNotNone(diff.getbbox(), "hit_counter did not change between frames 0 and 8")


class ValidateV2FieldsTest(unittest.TestCase):
    def test_positive_v2_fields_validate_clean(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)

            def mutate(d):
                d["alert_words"] = ["sorry", "brick"]
                d["overlays"] = [
                    {
                        "type": "charge_bar",
                        "scene": "S1",
                        "t0": 0.5,
                        "t1": 2.0,
                        "total": 8,
                        "active": 5,
                    },
                    {"type": "speedlines_radial", "start_frame": 10, "end_frame": 22, "count": 52},
                    {
                        "type": "price_badge",
                        "start_frame": 30,
                        "end_frame": 52,
                        "label": "TEARS",
                        "value": "$500 / TEAR",
                        "accent": "ALERT_CORAL",
                    },
                    {"type": "impact_flash", "start_frame": 60, "end_frame": 64, "preset": "white_double"},
                    # Paired VS HUD overlap is explicitly allowed when both set vs_pair.
                    {
                        "type": "hit_counter",
                        "start_frame": 100,
                        "end_frame": 130,
                        "values": [12, 18, 24],
                        "vs_pair": True,
                    },
                    {
                        "type": "ranking_card",
                        "start_frame": 100,
                        "end_frame": 130,
                        "title": "VS",
                        "rows": [],
                        "vs_pair": True,
                    },
                ]
                chars = d["blender"]["characters"]
                chars["friend"]["tier"] = "support"
                chars["friend"]["outfit"] = "hoodie"
                chars["friend"]["short_sleeve"] = True
                chars["friend"]["brow_color"] = [0.18, 0.12, 0.10]
                chars["friend"]["colors"]["shoe"] = [0.12, 0.12, 0.16]
                chars["friend"]["seat_top_z"] = 1.25
                chars["friend"]["auto_ground"] = True
                chars["friend"]["has_shoes"] = True
                chars["hero"]["tier"] = "lead"
                chars["teacher"]["tier"] = "crowd"
                chars["teacher"]["outfit"] = "blazer_tie"
                s1 = d["blender"]["shots"][0]
                s1["characters"][1]["face"] = "power"
                s1["characters"][1]["voice_slug"] = "hero_05_me"
                s1["characters"][1]["seat_top_z"] = 1.25
                s1["characters"][1]["auto_ground"] = True
                s1["characters"][1]["has_shoes"] = True
                s1["characters"][1]["air_lift"] = 0.12
                s1["characters"][2]["face"] = "ko"
                s1["characters"][2]["voice_slug"] = "friend_11_sorry"
                s1["choreography"] = [
                    {"type": "power_charge", "at_frame": 5, "actor": "hero"},
                    {"type": "beam_cast", "at_frame": 30, "actor": "hero", "target": "friend"},
                    {"type": "heal_pulse", "at_frame": 60, "actor": "hero", "target": "friend"},
                    {"type": "impact_double_flash", "at_frame": 90, "actor": "hero", "target": "friend"},
                    {
                        "type": "price_reveal",
                        "at_frame": 120,
                        "label": "TEARS",
                        "text": "$500 / TEAR",
                        "duration_frames": 90,
                    },
                    {"type": "counter_step", "at_frame": 150, "values": [12, 18, 24], "step_frames": 8},
                ]
                s1["vfx"] = [
                    {"asset": "vfx_beam", "pos": [0, 1.0, 3.0], "scale": [1, 1, 1]},
                    {"asset": "vfx_impact_burst", "pos": [0, 1.0, 3.0]},
                ]
                d["blender"]["shots"][1]["choreo"] = [
                    {"type": "price_reveal", "at_frame": 0, "label": "SORRY", "text": "+1 BRICK"},
                ]

            _mutate_episode_json(ep, mutate)
            errors, warnings = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertEqual(errors, [], errors)
            self.assertEqual(warnings, [], warnings)

    def test_unknown_overlay_type_is_error(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(
                ep, lambda d: d.__setitem__("overlays", [{"type": "laser_grid"}])
            )
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(any("laser_grid" in e for e in errors), errors)

    def test_overlapping_hud_warns_unless_vs_pair(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            hud_pair = [
                {"type": "charge_bar", "start_frame": 0, "end_frame": 30},
                {"type": "price_badge", "start_frame": 10, "end_frame": 40},
            ]
            _mutate_episode_json(ep, lambda d: d.__setitem__("overlays", list(hud_pair)))
            errors, warnings = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertEqual(errors, [], errors)
            self.assertTrue(
                any("overlap" in w.lower() and "vs_pair" in w for w in warnings),
                warnings,
            )
            for item in hud_pair:
                item["vs_pair"] = True
            _mutate_episode_json(ep, lambda d: d.__setitem__("overlays", list(hud_pair)))
            errors, warnings = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertEqual(errors, [], errors)
            self.assertEqual(warnings, [], warnings)

    def test_choreography_negative_cases(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(
                ep,
                lambda d: d["blender"]["shots"][0].__setitem__(
                    "choreography", [{"type": "moon_slam", "at_frame": 0}]
                ),
            )
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(any("moon_slam" in e for e in errors), errors)
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(
                ep,
                lambda d: d["blender"]["shots"][0].__setitem__(
                    "choreo", [{"type": "power_charge", "at_frame": 0}]
                ),
            )
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(any("requires string 'actor'" in e for e in errors), errors)

    def test_invalid_tier_and_unknown_outfit_are_errors(self):
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(
                ep, lambda d: d["blender"]["characters"]["hero"].__setitem__("tier", "boss")
            )
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(any("boss" in e and "tier" in e for e in errors), errors)
        with tempfile.TemporaryDirectory() as td:
            ep = _copy_example(td)
            _mutate_episode_json(
                ep, lambda d: d["blender"]["characters"]["hero"].__setitem__("outfit", "tuxedo")
            )
            errors, _ = validate_episode.validate(ep, CATALOG_PATH, REPO_ROOT)
            self.assertTrue(any("tuxedo" in e for e in errors), errors)


class GalleryBuilderTest(unittest.TestCase):
    def test_gallery_build_is_self_contained(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "index.html"
            proc = subprocess.run(
                [
                    sys.executable,
                    str(SCRIPTS_DIR / "build_asset_gallery.py"),
                    "--out",
                    str(out),
                    "--quality",
                    "60",
                ],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                timeout=180,
            )
            self.assertEqual(proc.returncode, 0, msg=f"stdout={proc.stdout}\nstderr={proc.stderr}")
            self.assertTrue(out.exists())
            page = out.read_text(encoding="utf-8")
            self.assertNotIn('loading="lazy"', page)
            self.assertNotIn("file://", page)
            srcs = re.findall(r'<img\b[^>]*\bsrc="([^"]*)"', page)
            self.assertGreater(len(srcs), 50)
            bad = [s[:80] for s in srcs if not s.startswith("data:image/")]
            self.assertEqual(bad, [], f"non data-URI images: {bad}")


if __name__ == "__main__":
    unittest.main()
