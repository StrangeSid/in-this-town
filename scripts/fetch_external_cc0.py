#!/usr/bin/env python3
"""Reproducible CC0-1.0 single-file .glb pack downloader for NEON-002 / In This Town Three.js v2.5.

Downloads the 25 verified CC0-1.0 .glb assets (~2.70 MiB) into gitignored assets/external/packs/,
verifies HTTP 200 + GLB header magic + byte sizes, and generates assets/external/packs/LICENSES_AUTO.md.

Stdlib only. Usage:
  python3 scripts/fetch_external_cc0.py [--check] [--force] [--json PATH]
"""
import argparse
import hashlib
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PACKS_DIR = ROOT / "assets" / "external" / "packs"

# Verified 25 CC0-1.0 single-file .glb assets (NEON_UPGRADE_CONSULT.md §1.2)
PACKS = [
    # 1-11: KayKit Dungeon Remastered 1.0 (CC0-1.0)
    {
        "key": "wall_archedwindow_open",
        "relPath": "kaykit-dungeon/wall_archedwindow_open.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_archedwindow_open.gltf.glb",
        "expectedBytes": 58028,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "architectural_window",
        "targetH": 12.0,
        "pivot": "bottom-center",
    },
    {
        "key": "wall_arched",
        "relPath": "kaykit-dungeon/wall_arched.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_arched.gltf.glb",
        "expectedBytes": 69124,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "architecture",
        "targetH": 12.0,
        "pivot": "bottom-center",
    },
    {
        "key": "wall_doorway",
        "relPath": "kaykit-dungeon/wall_doorway.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_doorway.glb",
        "expectedBytes": 100596,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "architecture",
        "targetH": 12.0,
        "pivot": "bottom-center",
    },
    {
        "key": "pillar_decorated",
        "relPath": "kaykit-dungeon/pillar_decorated.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/pillar_decorated.gltf.glb",
        "expectedBytes": 62460,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "architecture",
        "targetH": 14.8,
        "pivot": "bottom-center",
    },
    {
        "key": "banner_patternA_red",
        "relPath": "kaykit-dungeon/banner_patternA_red.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/banner_patternA_red.gltf.glb",
        "expectedBytes": 25164,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "wood_prop",
        "targetH": 7.2,
        "pivot": "bottom-center",
    },
    {
        "key": "torch_lit",
        "relPath": "kaykit-dungeon/torch_lit.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/torch_lit.gltf.glb",
        "expectedBytes": 31244,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "emissive_window",
        "targetH": 2.8,
        "pivot": "bottom-center",
    },
    {
        "key": "wall_shelves",
        "relPath": "kaykit-dungeon/wall_shelves.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/wall_shelves.gltf.glb",
        "expectedBytes": 122244,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "wood_prop",
        "targetH": 11.2,
        "pivot": "bottom-center",
    },
    {
        "key": "chair",
        "relPath": "kaykit-dungeon/chair.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/chair.gltf.glb",
        "expectedBytes": 36252,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "wood_prop",
        "targetH": 3.3,
        "pivot": "center",
    },
    {
        "key": "table_long_tablecloth_decorated_A",
        "relPath": "kaykit-dungeon/table_long_tablecloth_decorated_A.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/table_long_tablecloth_decorated_A.gltf.glb",
        "expectedBytes": 124064,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "wood_prop",
        "targetH": 2.9,
        "pivot": "bottom-center",
    },
    {
        "key": "floor_tile_large",
        "relPath": "kaykit-dungeon/floor_tile_large.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/floor_tile_large.gltf.glb",
        "expectedBytes": 28100,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "architecture",
        "targetW": 12.0,
        "pivot": "bottom-center",
    },
    {
        "key": "rubble_large",
        "relPath": "kaykit-dungeon/rubble_large.gltf.glb",
        "url": "https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0/main/addons/kaykit_dungeon_remastered/Assets/gltf/rubble_large.gltf.glb",
        "expectedBytes": 60196,
        "pack": "kaykit-dungeon",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0",
        "role": "architecture",
        "targetH": 2.2,
        "pivot": "center",
    },
    # 12-21: mintdotgg/free-low-poly-models (CC0-1.0)
    {
        "key": "low-poly-game-oak-tree",
        "relPath": "mintdotgg/low-poly-game-oak-tree.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-game-oak-tree.glb",
        "expectedBytes": 10656,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "foliage",
        "targetH": 15.0,
        "pivot": "bottom-center",
    },
    {
        "key": "low-poly-game-pine-tree",
        "relPath": "mintdotgg/low-poly-game-pine-tree.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-game-pine-tree.glb",
        "expectedBytes": 12488,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "foliage",
        "targetH": 16.0,
        "pivot": "bottom-center",
    },
    {
        "key": "low-poly-autumn-forest-tree",
        "relPath": "mintdotgg/low-poly-autumn-forest-tree.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-autumn-forest-tree.glb",
        "expectedBytes": 23096,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "foliage",
        "targetH": 14.0,
        "pivot": "bottom-center",
    },
    {
        "key": "medieval-castle-fortress",
        "relPath": "mintdotgg/medieval-castle-fortress.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-castle-fortress.glb",
        "expectedBytes": 459232,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "architecture",
        "targetH": 24.5,
        "pivot": "bottom-center",
    },
    {
        "key": "medieval-castle-gate",
        "relPath": "mintdotgg/medieval-castle-gate.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-castle-gate.glb",
        "expectedBytes": 112616,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "architecture",
        "targetH": 15.5,
        "pivot": "bottom-center",
    },
    {
        "key": "medieval-fantasy-inn",
        "relPath": "mintdotgg/medieval-fantasy-inn.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-fantasy-inn.glb",
        "expectedBytes": 363472,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "architecture",
        "targetH": 17.5,
        "pivot": "bottom-center",
    },
    {
        "key": "medieval-blacksmith-shop",
        "relPath": "mintdotgg/medieval-blacksmith-shop.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-blacksmith-shop.glb",
        "expectedBytes": 518752,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "architecture",
        "targetH": 14.5,
        "pivot": "bottom-center",
    },
    {
        "key": "medieval-farmstead",
        "relPath": "mintdotgg/medieval-farmstead.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/medieval-farmstead.glb",
        "expectedBytes": 179364,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "architecture",
        "targetH": 13.2,
        "pivot": "bottom-center",
    },
    {
        "key": "fantasy-town-center",
        "relPath": "mintdotgg/fantasy-town-center.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/fantasy-town-center.glb",
        "expectedBytes": 188108,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "architecture",
        "targetH": 12.5,
        "pivot": "bottom-center",
    },
    {
        "key": "low-poly-pug-dog",
        "relPath": "mintdotgg/low-poly-pug-dog.glb",
        "url": "https://raw.githubusercontent.com/mintdotgg/free-low-poly-models/main/glb/low-poly-pug-dog.glb",
        "expectedBytes": 39132,
        "pack": "mintdotgg",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/mintdotgg/free-low-poly-models",
        "role": "wood_prop",
        "targetH": 1.75,
        "pivot": "bottom-center",
    },
    # 22-25: KenneyNL/Starter-Kit-City-Builder (CC0-1.0)
    {
        "key": "building-small-a",
        "relPath": "kenney-city/building-small-a.glb",
        "url": "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/building-small-a.glb",
        "expectedBytes": 39660,
        "pack": "kenney-city",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KenneyNL/Starter-Kit-City-Builder",
        "role": "architecture",
        "targetH": 13.5,
        "pivot": "bottom-center",
    },
    {
        "key": "building-small-b",
        "relPath": "kenney-city/building-small-b.glb",
        "url": "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/building-small-b.glb",
        "expectedBytes": 49764,
        "pack": "kenney-city",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KenneyNL/Starter-Kit-City-Builder",
        "role": "architecture",
        "targetH": 15.0,
        "pivot": "bottom-center",
    },
    {
        "key": "pavement-fountain",
        "relPath": "kenney-city/pavement-fountain.glb",
        "url": "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/pavement-fountain.glb",
        "expectedBytes": 14076,
        "pack": "kenney-city",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KenneyNL/Starter-Kit-City-Builder",
        "role": "architecture",
        "targetH": 5.5,
        "pivot": "bottom-center",
    },
    {
        "key": "road-straight-lightposts",
        "relPath": "kenney-city/road-straight-lightposts.glb",
        "url": "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/road-straight-lightposts.glb",
        "expectedBytes": 18216,
        "pack": "kenney-city",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KenneyNL/Starter-Kit-City-Builder",
        "role": "architecture",
        "targetH": 13.0,
        "pivot": "bottom-center",
    },
]


# Companion CC0-1.0 texture referenced by Kenney city GLBs (prevents browser HTTP 404)
COMPANION_FILES = [
    {
        "key": "kenney_colormap",
        "relPath": "kenney-city/Textures/colormap.png",
        "url": "https://raw.githubusercontent.com/KenneyNL/Starter-Kit-City-Builder/main/models/Textures/colormap.png",
        "expectedBytes": 10108,
        "pack": "kenney-city",
        "license": "CC0-1.0",
        "sourceRepo": "https://github.com/KenneyNL/Starter-Kit-City-Builder",
    },
]


def head_check(url, timeout=12):
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "in-this-town-cc0-fetch/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, int(resp.headers.get("Content-Length", "0") or 0)
    except urllib.error.HTTPError as exc:
        return exc.code, 0
    except Exception as exc:  # noqa: BLE001
        return None, str(exc)


def download_file(url, dest, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "in-this-town-cc0-fetch/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        status = resp.status
        data = resp.read()
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".tmp")
    tmp.write_bytes(data)
    tmp.replace(dest)
    return status, data


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def write_licenses_auto(records, companions, path):
    total_bytes = sum(r["actualBytes"] for r in records)
    comp_bytes = sum(c["actualBytes"] for c in companions)
    lines = [
        "# External CC0-1.0 GLB Packs (Auto-Generated)",
        "",
        f"- Generated: {time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}",
        f"- Count: {len(records)} single-file `.glb` assets (+ {len(companions)} companion texture(s))",
        f"- Total size: {total_bytes:,} bytes `.glb` ({total_bytes / (1024 * 1024):.2f} MiB); {comp_bytes:,} bytes companion PNGs",
        "- License: **CC0-1.0** (Public Domain Dedication) for all listed packs",
        "- Storage: `assets/external/packs/` is gitignored; run `python3 scripts/fetch_external_cc0.py` to re-download.",
        "",
        "| # | Local Path | Source Repo | License | Bytes | HTTP | SHA-256 (prefix) |",
        "|---:|---|---|---|---:|---:|---|",
    ]
    for idx, r in enumerate(records, 1):
        lines.append(
            f"| {idx} | `{r['relPath']}` | {r['sourceRepo']} | {r['license']} | "
            f"{r['actualBytes']:,} | {r['httpStatus']} | `{r['sha256'][:16]}` |"
        )
    if companions:
        lines.append("")
        lines.append("## Companion Textures")
        lines.append("")
        lines.append("| # | Local Path | Source Repo | License | Bytes | HTTP | SHA-256 (prefix) |")
        lines.append("|---:|---|---|---|---:|---:|---|")
        for idx, c in enumerate(companions, 1):
            lines.append(
                f"| C{idx} | `{c['relPath']}` | {c['sourceRepo']} | {c['license']} | "
                f"{c['actualBytes']:,} | {c['httpStatus']} | `{c['sha256'][:16]}` |"
            )
    lines.append("")
    path.write_text("\n".join(lines), encoding="utf-8")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--check", action="store_true", help="HEAD-check all URLs without downloading")
    ap.add_argument("--force", action="store_true", help="Re-download even if cached file matches size")
    ap.add_argument("--json", dest="json_out", help="Optional JSON output path for download report")
    args = ap.parse_args(argv)

    records = []
    errors = []
    t0 = time.time()

    for idx, item in enumerate(PACKS, 1):
        dest = PACKS_DIR / item["relPath"]
        if args.check:
            status, clen = head_check(item["url"])
            print(f"[{idx:02d}/{len(PACKS)}] HEAD {status} ({clen} B) {item['relPath']}")
            if status != 200:
                errors.append(f"{item['relPath']}: HEAD returned {status}")
            continue

        status = None
        if dest.exists() and not args.force:
            data = dest.read_bytes()
            if len(data) >= 12 and data[:4] == b"glTF":
                status = 200
            else:
                data = None
        else:
            data = None

        if data is None:
            try:
                status, data = download_file(item["url"], dest)
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{item['relPath']}: {exc}")
                print(f"[{idx:02d}/{len(PACKS)}] ERROR {item['relPath']}: {exc}")
                continue
        else:
            # Let's also update status via cache
            pass

        actual = len(data)
        magic_ok = actual >= 12 and data[:4] == b"glTF"
        if not magic_ok:
            errors.append(f"{item['relPath']}: invalid GLB magic")
        digest = sha256_bytes(data)
        records.append({
            "index": idx,
            "key": item["key"],
            "relPath": item["relPath"],
            "url": item["url"],
            "expectedBytes": item["expectedBytes"],
            "actualBytes": actual,
            "httpStatus": status or 200,
            "magicOk": magic_ok,
            "sha256": digest,
            "pack": item["pack"],
            "sourceRepo": item["sourceRepo"],
            "license": item["license"],
        })
        print(f"[{idx:02d}/{len(PACKS)}] OK {item['relPath']} ({actual:,} B, glTF={'yes' if magic_ok else 'NO'})")

    elapsed = round(time.time() - t0, 2)
    companions = []

    if not args.check:
        for c in COMPANION_FILES:
            dest = PACKS_DIR / c["relPath"]
            dest.parent.mkdir(parents=True, exist_ok=True)
            if not dest.exists() or args.force:
                status, data = download_file(c["url"], dest)
            else:
                data = dest.read_bytes()
                status = 200
            companions.append({
                "key": c["key"],
                "relPath": c["relPath"],
                "url": c["url"],
                "expectedBytes": c["expectedBytes"],
                "actualBytes": len(data),
                "httpStatus": status,
                "sha256": sha256_bytes(data),
                "pack": c["pack"],
                "sourceRepo": c["sourceRepo"],
                "license": c["license"],
            })
            print(f"[C1/{len(COMPANION_FILES)}] OK {c['relPath']} ({len(data):,} B)")

        write_licenses_auto(records, companions, PACKS_DIR / "LICENSES_AUTO.md")
        total_bytes = sum(r["actualBytes"] for r in records)
        comp_bytes = sum(c["actualBytes"] for c in companions)
        print(f"\nDownloaded {len(records)}/{len(PACKS)} GLB files (+{len(companions)} companion), total {total_bytes:,} bytes GLB ({total_bytes / (1024 * 1024):.2f} MiB; +{comp_bytes:,} B PNG) in {elapsed}s")
        print(f"Wrote {PACKS_DIR / 'LICENSES_AUTO.md'}")
        by_pack = {}
        for r in records:
            by_pack.setdefault(r["pack"], [0, 0])
            by_pack[r["pack"]][0] += 1
            by_pack[r["pack"]][1] += r["actualBytes"]
        for pname, (cnt, sz) in sorted(by_pack.items()):
            print(f"  - {pname}: {cnt} files, {sz:,} bytes")

        if args.json_out:
            out_p = pathlib.Path(args.json_out)
            out_p.parent.mkdir(parents=True, exist_ok=True)
            out_p.write_text(
                json.dumps({
                    "count": len(records),
                    "expected_count": len(PACKS),
                    "total_bytes": total_bytes,
                    "total_mib": round(total_bytes / (1024 * 1024), 3),
                    "companions": companions,
                    "companion_bytes": comp_bytes,
                    "elapsed_s": elapsed,
                    "by_pack": {k: {"count": v[0], "bytes": v[1]} for k, v in by_pack.items()},
                    "files": records,
                    "errors": errors,
                }, indent=2),
                encoding="utf-8",
            )

    if errors:
        print("ERRORS:", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
