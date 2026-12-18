#!/usr/bin/env python3
"""Read-only, cron-friendly reachability checks for the three blog mirrors.

Configure BLOG_GH_URL, BLOG_ECS_URL and BLOG_JP_URL in the environment.  The
example.invalid defaults are deliberately non-production placeholders.  An
optional BLOG_FLAG_FILE marks account-level hiding of the GitHub mirror;
BLOG_OUT_FILE defaults to ./state/reachability_latest.json.

The normal cron invocation (without --json) writes nothing to stdout when all
mirrors are healthy.  With --json, an unhealthy run emits one JSON alert line;
healthy runs still honour the zero-byte stdout contract.  The complete report
is always written to BLOG_OUT_FILE.  This tool never modifies site content.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from urllib.request import Request, build_opener, ProxyHandler

# Always probe anonymously over direct egress: Clash proxy env vars would
# otherwise route checks through 192.168.10.1:7890 and produce false downs
# (same rationale as gh_visibility_probe.py, 2026-12-17).
urlopen = build_opener(ProxyHandler({})).open

FACES = ("github", "ecs", "japan")
ENV_KEYS = {"github": "BLOG_GH_URL", "ecs": "BLOG_ECS_URL", "japan": "BLOG_JP_URL"}
DEFAULT_URLS = {
    "github": "https://example.invalid/",
    "ecs": "https://example.invalid/",
    "japan": "https://example.invalid/",
}
TIMEOUT = 15
USER_AGENT = "DoudouBlogReachabilityGate/1.0 (+anonymous health check)"


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def header_value(headers: object, name: str) -> str:
    """Read a header case-insensitively, including plain-dict test doubles."""
    if headers is None:
        return ""
    getter = getattr(headers, "get", None)
    if callable(getter):
        value = getter(name)
        if value:
            return str(value).strip()
    items = getattr(headers, "items", None)
    if callable(items):
        for key, value in items():
            if str(key).lower() == name.lower():
                return str(value).strip()
    return ""


def nocache_url(url: str, epoch: int) -> str:
    parts = urlsplit(url)
    query = [(key, value) for key, value in parse_qsl(parts.query, keep_blank_values=True)
             if key != "nocache"]
    query.append(("nocache", str(epoch)))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


def _curl_once(url: str, timeout: int) -> tuple[int, str]:
    """Fallback probe via curl.

    Cloudflare in front of the Japan site resets Python urllib TLS
    handshakes (Errno 104) while curl succeeds — verified live on
    2026-12-18.  Keep the same (status, cf-cache-status) contract.
    """
    import subprocess
    import tempfile
    try:
        with tempfile.NamedTemporaryFile(mode="r+", suffix=".hdr") as hdr:
            proc = subprocess.run(
                ["curl", "-s", "-o", "/dev/null", "-D", hdr.name,
                 "-w", "%{http_code}", "--max-time", str(timeout),
                 "--noproxy", "*",
                 "-A", USER_AGENT, "-H", "Cache-Control: no-cache", url],
                capture_output=True, text=True, timeout=timeout + 5)
            code = int(proc.stdout.strip()) if proc.stdout.strip().isdigit() else 0
            hdr.seek(0)
            cache = ""
            for line in hdr:
                if line.lower().startswith("cf-cache-status:"):
                    cache = line.split(":", 1)[1].strip()
            return code, cache
    except Exception:
        return 0, ""


def get_once(url: str, timeout: int = TIMEOUT) -> tuple[int, str]:
    """Return (HTTP status, cf-cache-status); HTTP errors retain their status."""
    request = Request(url, method="GET", headers={
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml",
        "Cache-Control": "no-cache",
    })
    try:
        response = urlopen(request, timeout=timeout)
    except HTTPError as exc:
        code = int(exc.code)
        try:
            cache = header_value(exc.headers, "cf-cache-status")
        finally:
            exc.close()
        return code, cache
    except (URLError, OSError):
        # urllib blocked at transport level (TLS fingerprint reset etc.) — retry via curl
        return _curl_once(url, timeout)
    try:
        return int(response.getcode()), header_value(getattr(response, "headers", None), "cf-cache-status")
    finally:
        response.close()


def probe_face(face: str, url: str, flag_file: Path | None, *, now: str | None = None,
               clock=time.time) -> dict:
    probed_at = now or utc_now()
    result = {"url": url, "status": "down", "http_code": 0,
              "cf_cache_status": "", "probed_at": probed_at}
    try:
        code, cache = get_once(url)
    except (URLError, OSError, ValueError, TimeoutError):
        return result
    result.update(http_code=code, cf_cache_status=cache)
    if face == "japan":
        try:
            cache_code, _ = get_once(nocache_url(url, int(clock())))
        except (URLError, OSError, ValueError, TimeoutError):
            cache_code = 0
        # A cached 200 is not proof of origin health.  A successful uncached
        # request is live; a failed one behind HIT is cache-only.
        if code == 200:
            result["status"] = "cache-only" if cache.upper() == "HIT" and cache_code != 200 else "live"
    elif face == "github" and code == 404 and flag_file is not None and flag_file.is_file():
        result["status"] = "hidden"
    elif code == 200:
        result["status"] = "live"
    return result


def run(*, environ: dict | None = None, now: str | None = None, clock=time.time) -> dict:
    env = os.environ if environ is None else environ
    flag_value = env.get("BLOG_FLAG_FILE")
    flag_file = Path(flag_value) if flag_value else None
    timestamp = now or utc_now()
    report = {"ts": timestamp}
    for face in FACES:
        report[face] = probe_face(face, env.get(ENV_KEYS[face], DEFAULT_URLS[face]),
                                  flag_file, now=timestamp, clock=clock)
    return report


def write_report(report: dict, output: Path) -> None:
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def emit_alerts(report: dict, as_json: bool) -> None:
    unhealthy = [face for face in FACES if report[face]["status"] != "live"]
    if not unhealthy:
        return
    if as_json:
        alerts = [{"face": face, "status": report[face]["status"],
                   "http_code": report[face]["http_code"]} for face in unhealthy]
        print(json.dumps({"alerts": alerts}, ensure_ascii=False, separators=(",", ":")))
    else:
        details = "; ".join(
            f"{face}={report[face]['status']} (HTTP {report[face]['http_code']})"
            for face in unhealthy)
        print(f"ALERT {details}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", action="store_true",
                        help="emit unhealthy alerts as one JSON line (healthy stdout stays empty)")
    args = parser.parse_args(argv)
    report = run()
    output = Path(os.environ.get("BLOG_OUT_FILE", "./state/reachability_latest.json"))
    try:
        write_report(report, output)
    except OSError as exc:
        print(f"ERROR cannot write reachability report: {exc}", file=sys.stderr)
        if args.json:
            print(json.dumps({"alerts": [{"face": "output", "status": "error",
                                          "http_code": 0}]}, separators=(",", ":")))
        else:
            print("ALERT output=error (cannot write reachability report)")
        return 1
    for face in FACES:
        item = report[face]
        print(f"{face}: {item['status']} HTTP {item['http_code']}", file=sys.stderr)
    emit_alerts(report, args.json)
    return 0 if all(report[face]["status"] == "live" for face in FACES) else 1


if __name__ == "__main__":
    raise SystemExit(main())
