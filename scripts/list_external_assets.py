#!/usr/bin/env python3
"""List/filter the external-assets registry (assets/external/sources.json).

Stdlib only. Examples:
  python3 scripts/list_external_assets.py --list
  python3 scripts/list_external_assets.py --category animations --animated
  python3 scripts/list_external_assets.py --license CC0 --commit-safe
  python3 scripts/list_external_assets.py --compatible-with retarget_to_7_bone --json
  python3 scripts/list_external_assets.py --list --check-urls
"""
import argparse
import json
import pathlib
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
REGISTRY = ROOT / "assets" / "external" / "sources.json"


def load_registry(path=REGISTRY):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def filter_sources(sources, category=None, license_=None, animated=False,
                   commit_safe=False, compatible_with=None):
    out = []
    for s in sources:
        if category and s.get("category") != category:
            continue
        if license_ and str(s.get("license", "")).upper() != license_.upper():
            continue
        if animated and not s.get("animated"):
            continue
        if commit_safe and not s.get("commit_safe"):
            continue
        if compatible_with:
            fit = (s.get("compatibility") or {}).get("robux_r6_fit", "")
            blender = (s.get("compatibility") or {}).get("blender_5", "")
            if compatible_with not in (fit, blender):
                continue
        out.append(s)
    return out


def check_url(url, timeout=8):
    """Simple HEAD check (GET fallback). Returns (status_or_None, note)."""
    if not url:
        return None, "no-url"
    req = urllib.request.Request(url, method="HEAD",
                                   headers={"User-Agent": "list_external_assets/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, ""
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 405, 501):
            # Some origins reject HEAD; one GET probe, then report honestly.
            try:
                req2 = urllib.request.Request(
                    url, headers={"User-Agent": "list_external_assets/1.0",
                                  "Range": "bytes=0-1023"}, method="GET")
                with urllib.request.urlopen(req2, timeout=timeout) as resp:
                    return resp.status, "head-%s-get-ok" % exc.code
            except urllib.error.HTTPError as exc2:
                return exc2.code, "http-error"
            except Exception as exc2:  # noqa: BLE001 - CLI probe, report not crash
                return None, "%s: %s" % (type(exc2).__name__, exc2)
        return exc.code, "http-error"
    except Exception as exc:  # noqa: BLE001 - no-network must skip gracefully
        return None, "%s: %s" % (type(exc).__name__, exc)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--list", action="store_true", help="list matching sources (default)")
    ap.add_argument("--category", help="filter by category")
    ap.add_argument("--license", dest="license_", help="filter by license (exact, case-insensitive)")
    ap.add_argument("--animated", action="store_true", help="only animated sources")
    ap.add_argument("--commit-safe", action="store_true", help="only commit_safe sources")
    ap.add_argument("--compatible-with", help="match robux_r6_fit or blender_5 value")
    ap.add_argument("--json", action="store_true", help="emit JSON results")
    ap.add_argument("--check-urls", action="store_true", help="HEAD-check each matching URL")
    ap.add_argument("--registry", default=str(REGISTRY), help="path to sources.json")
    args = ap.parse_args(argv)

    data = load_registry(pathlib.Path(args.registry))
    sources = data.get("sources", [])
    matched = filter_sources(
        sources, category=args.category, license_=args.license_,
        animated=args.animated, commit_safe=args.commit_safe,
        compatible_with=args.compatible_with)

    results = []
    for s in matched:
        row = {
            "id": s.get("id"), "name": s.get("name"), "category": s.get("category"),
            "license": s.get("license"), "commit_safe": s.get("commit_safe"),
            "requires_login": s.get("requires_login"), "animated": s.get("animated"),
            "url": s.get("url"), "formats": s.get("formats"),
            "blender_5": (s.get("compatibility") or {}).get("blender_5"),
            "robux_r6_fit": (s.get("compatibility") or {}).get("robux_r6_fit"),
        }
        if args.check_urls:
            status, note = check_url(s.get("url", ""))
            row["http_status"] = status
            row["check_note"] = note
        results.append(row)

    if args.json:
        payload = {"count": len(results), "sources": results}
        if not args.category and not args.license_ and not args.animated \
                and not args.commit_safe and not args.compatible_with:
            payload["gated_sources"] = data.get("gated_sources", [])
            payload["schema"] = data.get("schema", {})
        print(json.dumps(payload, indent=2))
        return 0

    print("External assets: %d of %d sources" % (len(results), len(sources)))
    for r in results:
        flags = []
        if r["animated"]:
            flags.append("animated")
        if r["commit_safe"]:
            flags.append("commit-safe")
        if r["requires_login"]:
            flags.append("login")
        extra = ""
        if args.check_urls:
            extra = ("  http=%s %s" % (r.get("http_status"), r.get("check_note", ""))).strip()
        print("- [%s] %s (%s, %s) %s | %s -> %s%s" % (
            ", ".join(flags) or "static", r["id"], r["category"], r["license"],
            r["robux_r6_fit"], ",".join(r["formats"] or []), r["url"], extra))
    if not args.category and not args.license_ and not args.animated \
            and not args.commit_safe and not args.compatible_with:
        gated = data.get("gated_sources", [])
        if gated:
            print("\nGated/skipped (%d):" % len(gated))
            for g in gated:
                print("- %s — %s" % (g.get("url"), g.get("reason", "")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
