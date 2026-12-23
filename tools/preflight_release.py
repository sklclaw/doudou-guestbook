#!/usr/bin/env python3
"""Blog release preflight: required artifacts, site validation, and privacy scan."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import sys

TOOLS = Path(__file__).resolve().parent
REQUIRED = (
    "index.html", "data.json", "archive.json", "sitemap.xml", "robots.txt",
    "archive.html", "feed.xml", "feed.json", "search-index.json", "theme.css",
)
PRIVATE_ARTIFACTS = ("assets.json", "assets-search-index.json")


def preflight(root: Path) -> dict:
    root = root.resolve()
    missing = [name for name in REQUIRED if not (root / name).is_file() or (root / name).stat().st_size == 0]
    private = [name for name in PRIVATE_ARTIFACTS if (root / name).exists()]

    validate_cmd = [sys.executable, str(TOOLS / "validate_site.py"), "--root", str(root), "--json"]
    validate = subprocess.run(validate_cmd, capture_output=True, text=True, timeout=120)
    try:
        site = json.loads(validate.stdout)
    except ValueError:
        site = {"failed": True, "counts": {}, "findings": [{"check": "validator", "location": ".", "message": validate.stderr or validate.stdout or "invalid validator output"}]}

    secret = subprocess.run(
        [sys.executable, str(TOOLS / "secret_scan_public.py"), "--root", str(root),
         "--keys", str(TOOLS / "preflight-keys.txt")],
        capture_output=True, text=True, timeout=120,
    )
    secret_lines = [line for line in (secret.stdout + secret.stderr).splitlines() if line.strip()]

    failed = bool(missing or private or validate.returncode != 0 or secret.returncode != 0 or site.get("failed"))
    return {
        "status": "fail" if failed else "pass",
        "root": str(root),
        "missing_required": missing,
        "private_artifacts": private,
        "site_validation": {
            "returncode": validate.returncode,
            "counts": site.get("counts", {}),
            "findings": site.get("findings", []),
        },
        "secret_scan": {
            "returncode": secret.returncode,
            "findings": secret_lines,
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=TOOLS.parent)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    report = preflight(args.root)
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f"Preflight: {report['status'].upper()} ({args.root})")
        if report["missing_required"]:
            print("Missing required: " + ", ".join(report["missing_required"]))
        if report["private_artifacts"]:
            print("Private artifacts in public root: " + ", ".join(report["private_artifacts"]))
        print(f"Site findings: {sum(report['site_validation']['counts'].values())}")
        print(f"Secret findings: {len(report['secret_scan']['findings'])}")
    return 0 if report["status"] == "pass" else 1


if __name__ == "__main__":
    raise SystemExit(main())
